"""Admin credentials, persistent sessions and schema migration."""
import getpass
import hashlib
import hmac
import os
import secrets
import sqlite3
import time
from http.cookies import SimpleCookie, CookieError
from pathlib import Path
from challenges import connection, ROOT

ROUNDS = 310000

def password_hash(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), ROUNDS)
    return f'pbkdf2_sha256${ROUNDS}${salt}${digest.hex()}'

def migrate():
    path = Path(os.environ.get('CLUB_DB', ROOT / 'challenges.sqlite3'))
    existing = path.exists()
    with connection() as db:
        if existing and not db.execute("SELECT 1 FROM sqlite_master WHERE name='schema_version'").fetchone():
            backup = path.with_name(path.name + '.pre-admin-' + secrets.token_hex(4))
            with sqlite3.connect(backup) as copy:
                db.backup(copy)
            backup.chmod(0o600)
        db.execute('PRAGMA journal_mode=WAL')
        db.executescript("""
        BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS admin_sessions(token TEXT PRIMARY KEY, csrf TEXT, expires INTEGER);
        CREATE TABLE IF NOT EXISTS login_failures(ip TEXT, at INTEGER);
        CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, at INTEGER, actor TEXT, action TEXT, record_type TEXT, record_id INTEGER, summary TEXT);
        INSERT OR IGNORE INTO schema_version VALUES(1);
        COMMIT;
        """)

def audit(db, action, kind='', ident=None, summary=''):
    db.execute('INSERT INTO audit_log(at,actor,action,record_type,record_id,summary) VALUES(?,?,?,?,?,?)',
               (int(time.time()), os.getenv('ADMIN_USER','admin'), action, kind, ident, summary))

def login(data, ip):
    username, password = data.get('username'), data.get('password')
    if not all(isinstance(v,str) and len(v)<=1024 for v in (username,password)):
        return 400, None
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM login_failures WHERE at<=?', (time.time()-900,))
        if db.execute('SELECT count(*) FROM login_failures WHERE ip=?',(ip,)).fetchone()[0]>=5:
            return 429, None
        configured = os.getenv('ADMIN_PASSWORD_HASH','')
        try:
            scheme, rounds, salt, expected = configured.split('$')
            if scheme!='pbkdf2_sha256' or not 200000<=int(rounds)<=5000000 or len(bytes.fromhex(salt))<16:
                raise ValueError()
            actual = hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),int(rounds)).hex()
            valid = hmac.compare_digest(expected,actual) & hmac.compare_digest(username.encode(),os.getenv('ADMIN_USER','').encode())
        except (ValueError,TypeError):
            valid = False
        if not valid or not os.getenv('ADMIN_USER'):
            db.execute('INSERT INTO login_failures VALUES(?,?)',(ip,time.time()))
            audit(db,'failed login')
            return 401,None
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        db.execute('DELETE FROM admin_sessions WHERE expires<=?',(time.time(),))
        db.execute('INSERT INTO admin_sessions VALUES(?,?,?)',(key(token),csrf,time.time()+28800))
        db.execute('DELETE FROM login_failures WHERE ip=?',(ip,))
        audit(db,'login')
        return 200,token

def key(token):
    return hashlib.sha256(token.encode()).hexdigest()

def session(header):
    cookie = SimpleCookie()
    try:
        cookie.load(header or '')
    except CookieError:
        return None
    if 'club_admin' in cookie:
        with connection() as db:
            return db.execute('SELECT * FROM admin_sessions WHERE token=? AND expires>?',(key(cookie['club_admin'].value),time.time())).fetchone()
