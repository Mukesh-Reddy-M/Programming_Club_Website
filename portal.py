"""Club administration reports and record lifecycle."""
import csv
import hashlib
import io
import json
import re
import sqlite3
import tempfile
import time
from pathlib import Path
from challenges import connection
from validation import Invalid
from admin_security import audit

def init():
    with connection() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS record_times(kind TEXT,id INTEGER,updated INTEGER,PRIMARY KEY(kind,id));
        CREATE TABLE IF NOT EXISTS lifecycle(kind TEXT,id INTEGER,state TEXT,PRIMARY KEY(kind,id));
        CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY,challenge_id INTEGER,challenge_version INTEGER,language TEXT,verdict TEXT,passed INTEGER,total INTEGER,runtime_ms INTEGER,code TEXT,created_at INTEGER,client_id TEXT,signature TEXT);
        CREATE TABLE IF NOT EXISTS validations(digest TEXT PRIMARY KEY,passed INTEGER,at INTEGER);
        CREATE TABLE IF NOT EXISTS registrations(id INTEGER PRIMARY KEY,event_id INTEGER,name TEXT,email TEXT COLLATE NOCASE,roll_no TEXT,created_at INTEGER, UNIQUE(event_id,email));
        CREATE TABLE IF NOT EXISTS registration_attempts(ip TEXT,at INTEGER);
        CREATE TABLE IF NOT EXISTS uploads(filename TEXT PRIMARY KEY,mime TEXT);
        """)

    # Register bundled posters once for both the archive and homepage photo strip.
    from challenges import ROOT
    with connection() as db:
        db.execute("CREATE TABLE IF NOT EXISTS bundled_posters(filename TEXT PRIMARY KEY,mime TEXT NOT NULL)")
        if not db.execute("SELECT 1 FROM schema_version WHERE version=3").fetchone():
            for event in json.loads((ROOT/"legacy-events.json").read_text()):
                name=event.get("poster")
                if name and Path(name).name==name:
                    mime={".jpg":"image/jpeg",".png":"image/png"}[Path(name).suffix]
                    db.execute("INSERT OR IGNORE INTO bundled_posters VALUES(?,?)",(name,mime))
            db.execute("INSERT INTO schema_version VALUES(3)")

def digest(record):
    return hashlib.sha256(json.dumps({k:record[k] for k in ('samples','tests','solutions')},sort_keys=True).encode()).hexdigest()

def lifecycle(data):
    kind, ident, op=data.get('kind'),data.get('id'),data.get('action')
    if kind not in ('challenges','events','announcements','team') or type(ident)!=int: raise Invalid('Invalid record.')
    table='challenges' if kind=='challenges' else 'club_content'
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute('SELECT * FROM '+table+' WHERE id=?',(ident,)).fetchone()
        if not row or (table=='club_content' and row['kind']!=kind): raise Invalid('Record not found.',status=404)
        if row['version']!=data.get('version'): raise Invalid('Record changed. Reload first.',status=409)
        fields=json.loads(row['data'])
        if op in ('up','down') and kind=='team':
            roster=[(r['id'],json.loads(r['data'])) for r in db.execute("SELECT id,data FROM club_content WHERE kind='team' AND id NOT IN (SELECT id FROM lifecycle WHERE kind='team') ORDER BY id")]
            roster.sort(key=lambda pair:pair[1].get('order',0))
            idx=next(i for i,pair in enumerate(roster) if pair[0]==ident)
            other=idx+(-1 if op=='up' else 1)
            if 0<=other<len(roster):
                roster[idx],roster[other]=roster[other],roster[idx]
                for i,(member_id,member) in enumerate(roster):
                    if member.get('order')!=i:
                        member['order']=i
                        db.execute("UPDATE club_content SET data=?,version=version+1 WHERE id=?",(json.dumps(member),member_id))
        elif op=='duplicate':
            fields['title']=fields['title'][:113]+' (copy)'
            for k in ('opens','closes','start','end','deadline'):
                if k in fields: fields[k]=''
            if kind=='events':
                for key in ('slug','archived','year','winner','ranges','timing','source','prefix'): fields.pop(key,None)
            if kind=='team': fields['name']=fields['title']
            if table=='challenges': cur=db.execute('INSERT INTO challenges(version,published,data) VALUES(1,0,?)',(json.dumps(fields),))
            else: cur=db.execute('INSERT INTO club_content(kind,version,published,data) VALUES(?,1,0,?)',(kind,json.dumps(fields)))
            ident=cur.lastrowid
            db.execute('INSERT OR REPLACE INTO record_times VALUES(?,?,?)',(kind,ident,time.time()))
        elif op=='purge':
            state=db.execute('SELECT state FROM lifecycle WHERE kind=? AND id=?',(kind,ident)).fetchone()
            if not state or state[0]!='trash' or fields['title']!=data.get('confirmation'): raise Invalid('Type the exact title of a trashed record.')
            # Retain the identifier to prevent historical submissions being reassigned.
            db.execute('UPDATE '+table+' SET data=?,published=0,version=version+1 WHERE id=?',(json.dumps({}),ident))
            db.execute("UPDATE lifecycle SET state='purged' WHERE kind=? AND id=?",(kind,ident))
        elif op in ('trash','restore','archive'):
            db.execute('UPDATE '+table+' SET published=0,version=version+1 WHERE id=?',(ident,))
            if op=='restore': db.execute('DELETE FROM lifecycle WHERE kind=? AND id=?',(kind,ident))
            else: db.execute('INSERT OR REPLACE INTO lifecycle VALUES(?,?,?)',(kind,ident,op))
        else: raise Invalid('Unknown action.')
        audit(db,op,kind,ident)
        return ident

def inventory():
    with connection() as db:
        result=[]
        for table in ('challenges','club_content'):
            for row in db.execute('SELECT * FROM '+table+' ORDER BY id DESC'):
                kind='challenges' if table=='challenges' else row['kind']
                state=db.execute('SELECT state FROM lifecycle WHERE kind=? AND id=?',(kind,row['id'])).fetchone()
                if state and state[0]=='purged': continue
                result.append({**json.loads(row['data']),'kind':kind,'id':row['id'],'version':row['version'],'published':bool(row['published']),'state':state[0] if state else ''})
        return result

def submission(item, data, result, runtime, client):
    code=data['source']
    normalized=re.sub(r'//[^\n]*|/\*[\s\S]*?\*/|#[^\n]*','',code)
    normalized=re.sub(r'\b[A-Za-z_]\w*\b','v',normalized)
    signature=hashlib.sha256(re.sub(r'\s+','',normalized).encode()).hexdigest()
    passed=re.match(r'(\d+) /',result['output'])
    with connection() as db:
        db.execute('INSERT INTO submissions(challenge_id,challenge_version,language,verdict,passed,total,runtime_ms,code,created_at,client_id,signature) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                   (item['id'],item['version'],data['language'],result['status'],int(passed[1]) if passed else 0,len(item['samples'])+len(item['tests']),runtime,code,int(time.time()),client,signature))

def report(kind):
    tables={'activity':'audit_log','submissions':'submissions','registrations':'registrations'}
    with connection() as db:
        rows=[dict(r) for r in db.execute('SELECT * FROM '+tables[kind]+' ORDER BY id DESC')]
    if kind=='submissions':
        owners={}
        for r in rows:
            if r['verdict']=='Accepted': owners.setdefault((r['challenge_id'],r['language'],r['signature']),set()).add(r['client_id'])
        for r in rows:
            signature=r.pop('signature')
            r['similar']=r['verdict']=='Accepted' and len(owners.get((r['challenge_id'],r['language'],signature),()))>1
    return rows

def export_csv(rows):
    out=io.StringIO()
    if rows:
        writer=csv.DictWriter(out,fieldnames=rows[0].keys(),extrasaction='ignore')
        writer.writeheader()
        for row in rows:
            writer.writerow({k:("'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v) for k,v in row.items()})
    return out.getvalue().encode('utf-8-sig')

def backup():
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/'backup.db'
        with connection() as source, sqlite3.connect(path) as dest: source.backup(dest)
        return path.read_bytes()
