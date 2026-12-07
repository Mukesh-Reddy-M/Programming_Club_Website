"""Local compiler demo for the project owner's own code. Run: python3 server.py"""
from html import escape
import problems
import challenges
import club_content
from urllib.parse import urlsplit, parse_qs
import errno
import json
import os
import admin_security as auth
from validation import Invalid
import event_admin
import migrate_roster
import portal
import time
import uuid
from http.cookies import SimpleCookie
import hmac
import shutil
import sys
import threading
import getpass
import signal
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", "8765"))
HOST = os.getenv("ALLOWED_HOST", f"127.0.0.1:{PORT}")
LOCAL = urlsplit("//"+HOST).hostname in ("127.0.0.1","localhost","::1")
ORIGIN = ("http://" if LOCAL else "https://")+HOST
WORKERS = threading.BoundedSemaphore(max(1,int(os.getenv("EXEC_WORKERS","2"))))
VERSIONS = {}
SANDBOX = []
WARNING = "UNSANDBOXED - local trusted use only"
LANGUAGES = {
    "C": ("main.c", ["cc", "-std=c17", "main.c", "-o", "program"], ["./program"]),
    "C++": ("main.cpp", ["c++", "-std=c++17", "main.cpp", "-o", "program"], ["./program"]),
    "Python": ("main.py", None, ["python3", "-I", "main.py"]),
    "Java": ("Main.java", ["javac", "-proc:none", "Main.java"], ["java", "-Xmx128m", "-cp", ".", "Main"]),
}
FILES = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
         "/app.js": ("app.js", "text/javascript"), "/assets/club-logo.png": ("assets/club-logo.png", "image/png")}


FILES.update({"/home.js": ("home.js","text/javascript"), "/home.css": ("home.css","text/css"), "/assets/lab.jpg": ("assets/lab.jpg","image/jpeg"),"/admin": ("admin.html", "text/html"), "/admin.js": ("admin.js","text/javascript")})
FILES["/home-ui.js"] = ("home-ui.js", "text/javascript")
FILES["/admin.css"] = ("admin.css", "text/css")
FILES["/admin-content.js"] = ("admin-content.js", "text/javascript")
FILES["/"] = ("home.html", "text/html; charset=utf-8")
FILES["/navigation.css"] = ("navigation.css", "text/css")
FILES["/events"] = ("events.html", "text/html; charset=utf-8")
FILES["/events.js"] = ("events.js", "text/javascript")
FILES["/events.css"] = ("events.css", "text/css")
FILES["/assets/varchas-wordmark.png"] = ("assets/varchas-wordmark.png", "image/png")
FILES["/team"] = ("team.html", "text/html; charset=utf-8")
FILES["/team.js"] = ("team.js", "text/javascript")
FILES["/team.css"] = ("team.css", "text/css")
FILES["/team-group.svg"] = ("team-group.svg", "image/svg+xml")
FILES["/arcade"] = ("arcade.html", "text/html; charset=utf-8")
FILES["/arcade.css"] = ("arcade.css", "text/css")
for script in ("arcade.js", "snake.js", "mines.js", "maze.js", "typing.js", "circuit.js", "tictactoe.js"):
    FILES["/" + script] = (script, "text/javascript")



def detect_judge():
    global SANDBOX, WARNING
    for language, exe in (("C","cc"),("C++","c++"),("Python","python3"),("Java","javac")):
        try:
            executables = [exe,"java"] if language=="Java" else [exe]
            versions = [subprocess.check_output([tool,"-version" if language=="Java" else "--version"], stderr=subprocess.STDOUT, timeout=5).decode(errors="replace").splitlines()[0] for tool in executables]
            VERSIONS[language] = " / ".join(versions)
        except (OSError, subprocess.SubprocessError, IndexError):
            VERSIONS[language] = ""
    if sys.platform.startswith("linux") and shutil.which("bwrap"):
        args = ["bwrap","--die-with-parent","--unshare-all","--new-session","--proc","/proc","--dev","/dev","--tmpfs","/tmp"]
        for directory in ("/usr","/bin","/lib","/lib64"):
            if Path(directory).exists(): args += ["--ro-bind",directory,directory]
        if subprocess.run(args+["/bin/true"],capture_output=True).returncode==0:
            SANDBOX=args
            WARNING="Isolated with bubblewrap"
    print(WARNING, flush=True)

def execute(command, directory, stdin, timeout):
    with tempfile.TemporaryFile() as output:
        command = [sys.executable, "-I", str(ROOT/"judge_exec.py"), str(timeout), *command]
        if SANDBOX:
            command = [*SANDBOX,"--bind",directory,"/work","--chdir","/work","--ro-bind",str(ROOT/"judge_exec.py"),"/judge_exec.py",sys.executable,"-I","/judge_exec.py",*command[3:]]
        proc = subprocess.Popen(command, cwd=directory, stdin=subprocess.PIPE,
                                stdout=output, stderr=output, start_new_session=True,
                                env={"PATH":os.defpath,"HOME":"/work" if SANDBOX else directory,"TMPDIR":"/tmp" if SANDBOX else directory,"LANG":"C"})
        try:
            proc.communicate(stdin.encode(), timeout=timeout)
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
        output.seek(0)
        data = output.read(65537)
        message = data[:65536].decode(errors="replace").replace(directory, "<work>").replace(str(ROOT), "<server>")
        if len(data) > 65536:
            return 1, message + "\nOutput limit exceeded."
        return proc.returncode, message


def evaluate(language, source, stdin, action, tests):
    filename, compiler, runner = LANGUAGES[language]
    with tempfile.TemporaryDirectory() as directory:
        Path(directory, filename).write_text(source)
        if compiler:
            code, message = execute(compiler, directory, "", 20)
            if code:
                output = message
                if action == "submit":
                    output = f"0 / {len(tests)} test cases passed. Compilation failed before testing.\n{message}"
                return {"status": "Compilation error", "output": output}
        if action == "run":
            code, message = execute(runner, directory, stdin, 4)
            return {"status": "Runtime error" if code else "Finished", "output": message}

        passed = 0
        verdict = "Accepted"
        for case_input, expected in tests:
            try:
                code, message = execute(runner, directory, case_input, 4)
            except subprocess.TimeoutExpired:
                verdict = "Time limit exceeded"
                break
            if code:
                if verdict != "Time limit exceeded":
                    verdict = "Runtime error"
            elif message.strip() == expected.strip():
                passed += 1
            elif verdict == "Accepted":
                verdict = "Wrong answer"
        return {"status": verdict, "output": f"{passed} / {len(tests)} test cases passed."}


def validate_reference(payload):
    record=challenges.validated({**payload,"published":True})
    cases=record["samples"]+record["tests"]
    results={}
    passed=False
    if not LOCAL and not SANDBOX: raise Invalid("An isolated judge is required.",status=503)
    if not WORKERS.acquire(timeout=10): raise Invalid("Judge busy, try again",status=503)
    try:
        for language,source in record["solutions"].items():
            if not source.strip(): continue
            rows=results[language]=[]
            filename,compiler,runner=LANGUAGES[language]
            with tempfile.TemporaryDirectory() as directory:
                Path(directory,filename).write_text(source)
                build_error=""
                if not VERSIONS.get(language): build_error=language+" is unavailable."
                elif compiler:
                    try:
                        code,message=execute(compiler,directory,"",20)
                        if code: build_error=message or "Compilation failed."
                    except subprocess.TimeoutExpired: build_error="Compilation timed out."
                for inp,expected in cases:
                    begin=time.monotonic()
                    actual=build_error
                    status="CE"
                    if not build_error:
                        try:
                            code,actual=execute(runner,directory,inp,4)
                            status="RTE" if code else ("Pass" if actual.strip()==expected.strip() else "Fail")
                        except subprocess.TimeoutExpired:
                            status,actual="TLE","Time limit exceeded."
                    rows.append(dict(status=status,actual=actual[:4000],expected=expected,ms=round((time.monotonic()-begin)*1000)))
            passed |= all(r["status"]=="Pass" for r in rows)
    finally: WORKERS.release()
    with challenges.connection() as db:
        db.execute("INSERT OR REPLACE INTO validations VALUES(?,?,?)",(portal.digest(record),int(passed),int(time.time())))
    return {"results":results,"passed":passed,"duplicates":[i+1 for i,case in enumerate(cases) if case in cases[:i]],
            "unmatched":[i+1 for i in range(len(cases)) if all(rows[i]["status"]!="Pass" for rows in results.values())]}

class CompilerServer(ThreadingHTTPServer):
    # Request threads share a bounded judge queue; child limits run after exec.
    allow_reuse_address = True


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, data, mime="application/json", headers=None):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header("X-Content-Type-Options", "nosniff")
        for k,v in (headers or {}).items(): self.send_header(k,v)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        policy = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'"
        if urlsplit(self.path).path == "/arcade":
            policy += "; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com"
        self.send_header("Content-Security-Policy", policy)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.reply(403, {})
        url = urlsplit(self.path)
        params = parse_qs(url.query, keep_blank_values=True)
        if url.path == "/admin/login":
            return self.reply(200,(ROOT/"admin-login.html").read_bytes(),"text/html; charset=utf-8")
        if url.path.startswith(("/admin","/api/admin")) or "preview" in params:
            session = auth.session(self.headers.get("Cookie"))
            if not session:
                if url.path.startswith("/api/") or url.path=="/examples":
                    return self.reply(401,{"error":"Session expired"})
                return self.reply(303,b"",headers={"Location":"/admin/login"})
            if url.path=="/api/admin/session":
                return self.reply(200,{"csrf":session["csrf"],"warning":WARNING,"languages":VERSIONS})
        if url.path=="/api/admin/inventory": return self.reply(200,portal.inventory())
        if url.path=="/api/admin/attention":
            with challenges.connection() as db:
                failures=db.execute("SELECT count(*) FROM validations WHERE passed=0").fetchone()[0]
                drafts=db.execute("SELECT kind,id FROM record_times WHERE updated<?",(time.time()-14*86400,)).fetchall()
            return self.reply(200,{"failures":failures,"older":[list(r) for r in drafts]})
        report=url.path.rsplit("/",1)[-1]
        if url.path.startswith("/api/admin/") and report in ("submissions","registrations","activity"):
            rows=portal.report(report)
            if report=="registrations" and params.get("event_id"): rows=[r for r in rows if str(r["event_id"])==params["event_id"][0]]
            if "csv" in params:
                with challenges.connection() as db: auth.audit(db,"export",report)
                return self.reply(200,portal.export_csv(rows),"text/csv",{"Content-Disposition":f'attachment; filename="{report}.csv"'})
            return self.reply(200,rows)
        if url.path=="/api/admin/backup":
            with challenges.connection() as db: auth.audit(db,"export","backup")
            filename="club-backup-"+challenges.clock()[:10].replace("-","")+".sqlite3"
            return self.reply(200,portal.backup(),"application/octet-stream",{"Content-Disposition":"attachment; filename="+filename})
        if url.path=="/api/team": return self.reply(200,sorted(club_content.records("team",True),key=lambda r:r.get("order",0)))
        if url.path.startswith("/assets/events/uploads/"):
            name=url.path[len("/assets/events/uploads/"):]
            with challenges.connection() as db: row=db.execute("SELECT mime FROM uploads WHERE filename=?",(name,)).fetchone()
            if not row or "/" in name: return self.reply(404,{})
            return self.reply(200,(ROOT/"assets/events/uploads"/name).read_bytes(),row[0])
        if url.path.startswith("/assets/events/"):
            name=url.path[len("/assets/events/"):]
            with challenges.connection() as db:
                poster=db.execute("SELECT mime FROM bundled_posters WHERE filename=?",(name,)).fetchone()
            if not poster or Path(name).name!=name: return self.reply(404,{})
            return self.reply(200,(ROOT/"assets/events"/name).read_bytes(),poster[0])
        if url.path == "/api/events":
            return self.reply(200, club_content.public_events())
        if url.path == "/api/admin/content":
            kind = params.get("kind", [""])[0]
            if kind not in club_content.KINDS:
                return self.reply(400, {"error": "Unknown content section."})
            return self.reply(200, club_content.records(kind))
        if url.path == "/problems" or (url.path == "/" and not {"id", "preview"}.intersection(params)):
            now = challenges.clock()
            visible = problems.available(challenges.records(), now)
            if url.path == "/problems":
                return self.reply(200, problems.render(visible, now), "text/html; charset=utf-8")
            featured = next((r for r in visible if r["closes"] > now), None)
            page = (ROOT / "home.html").read_text()
            if featured:
                state, title = "WEEKLY CHALLENGE", featured["title"]
                action = f'<a href="/?id={featured["id"]}">Solve challenge →</a>'
            else:
                state, title = "WEEKLY CHALLENGES", "Problem Library"
                action = '<a href="/problems">View problems →</a>'
            page = page.replace("<!-- state -->",state).replace("<!-- action -->",action).replace("<!-- title -->",escape(title))
            page = page.replace("<!-- announcements -->", club_content.announcements_html())
            return self.reply(200, page.encode(), "text/html; charset=utf-8")
        if url.path in ("/api/admin", "/api/challenge", "/examples"):
            items = challenges.records()
            item = challenges.current(items)
            if url.path == "/api/admin":
                return self.reply(200, {"records":items,"blank":challenges.blank()})
            params = parse_qs(url.query)
            preview = "preview" in params
            if preview or "id" in params:
                key = params.get("preview", params.get("id"))[0]
                item = next((i for i in items if str(i["id"]) == key and (preview or (i["published"] and i["opens"] <= challenges.clock()))), None)
            if not item:
                return self.reply(404, {"error":"No challenge available."})
            if url.path == "/examples":
                return self.reply(200, {k:{"filename":v,"source":item["starters"][k]} for k,v in challenges.FILENAMES.items()})
            return self.reply(200, {**challenges.student(item, preview),"languages":[k for k,v in VERSIONS.items() if v]})
        if url.path in FILES:
            path, mime = FILES[url.path]
            if url.path == "/" and {"id", "preview"}.intersection(params):
                path, mime = "index.html", "text/html; charset=utf-8"
            return self.reply(200, (ROOT / path).read_bytes(), mime)
        self.reply(404, {})

    def do_DELETE(self):
        if self.headers.get("Host")!=HOST or self.headers.get("Origin")!=ORIGIN: return self.reply(403,{})
        if not auth.session(self.headers.get("Cookie")): return self.reply(401,{"error":"Session expired"})
        return self.reply(405,{"error":"Use the record management action."})

    def do_POST(self):
        if self.headers.get("Host") != HOST or self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {})
        if self.path.startswith("/api/admin") and self.path!="/api/admin/login" and not auth.session(self.headers.get("Cookie")):
            return self.reply(401,{"error":"Session expired"})
        if self.path not in ("/execute","/api/admin", "/api/admin/content","/api/admin/login","/api/admin/logout","/api/admin/validate","/api/admin/manage","/api/admin/upload","/api/events/register") or self.headers.get("Content-Type") != "application/json":
            return self.reply(400, {})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= (4200000 if self.path=="/api/admin/upload" else 1500000):
                return self.reply(413, {})
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                return self.reply(400, {})
            cookie_flags = "; Path=/; HttpOnly; SameSite=Strict" + ("" if LOCAL else "; Secure")
            if self.path == "/api/admin/login":
                status,token=auth.login(data,self.client_address[0])
                if not token: return self.reply(status,{"error":"Sign-in failed."})
                return self.reply(200,{},headers={"Set-Cookie":"club_admin="+token+"; Max-Age=28800"+cookie_flags})
            if self.path.startswith("/api/admin"):
                session=auth.session(self.headers.get("Cookie"))
                if not session: return self.reply(401,{"error":"Session expired"})
                if not hmac.compare_digest(self.headers.get("X-CSRF-Token","").encode(),session["csrf"].encode()):
                    return self.reply(403,{"error":"Invalid session token."})
                if self.path=="/api/admin/logout":
                    with challenges.connection() as db:
                        db.execute("DELETE FROM admin_sessions WHERE token=?",(session["token"],))
                        auth.audit(db,"logout")
                    return self.reply(200,{},headers={"Set-Cookie":"club_admin=; Max-Age=0"+cookie_flags})
            if self.path=="/api/events/register":
                event_admin.register(data,self.client_address[0])
                return self.reply(201,{})
            if self.path=="/api/admin/upload": return self.reply(201,{"url":event_admin.upload(data)})
            if self.path=="/api/admin/manage": return self.reply(200,{"id":portal.lifecycle(data)})
            if self.path=="/api/admin/validate": return self.reply(200,validate_reference(data))
            if self.path in ("/api/admin/content","/api/admin"):
                kind=data.get("kind") if self.path.endswith("content") else "challenges"
                override=False
                if kind=="challenges" and data.get("published"):
                    record=challenges.validated(data)
                    with challenges.connection() as db:
                        valid=db.execute("SELECT passed FROM validations WHERE digest=?",(portal.digest(record),)).fetchone()
                    override=not valid or not valid[0]
                    if override and data.get("override") is not True:
                        raise Invalid("Run reference solutions before publishing, or explicitly choose Publish anyway.","solutions")
                prior=None
                if data.get("id") is not None:
                    if type(data["id"])!=int or type(data.get("version"))!=int: raise Invalid("Invalid record identifier or version.")
                    table="challenges" if kind=="challenges" else "club_content"
                    with challenges.connection() as db:
                        prior=db.execute("SELECT published FROM "+table+" WHERE id=?",(data["id"],)).fetchone()
                        if db.execute("SELECT 1 FROM lifecycle WHERE kind=? AND id=?",(kind,data["id"])).fetchone(): raise Invalid("Restore this record before editing.",status=409)
                ident=challenges.save(data) if self.path=="/api/admin" else club_content.save(data)
                with challenges.connection() as db:
                    db.execute("INSERT OR REPLACE INTO record_times VALUES(?,?,?)",(kind,ident,time.time()))
                    auth.audit(db,"update" if prior else "create",kind,ident)
                    if bool(prior and prior[0])!=bool(data.get("published")): auth.audit(db,"publish" if data.get("published") else "unpublish",kind,ident)
                    if override: auth.audit(db,"validation override",kind,ident)
                return self.reply(200,{"id":ident})
            if not all(isinstance(data.get(k), str) for k in ("language", "source", "stdin", "action")):
                return self.reply(400, {})
            if data["action"] not in ("run", "submit") or data["language"] not in LANGUAGES:
                return self.reply(400, {})
            item = next((i for i in challenges.records() if i["id"] == data.get("id") and i["published"] and i["opens"] <= challenges.clock()),None)
            if not item or item["version"] != data.get("version"):
                return self.reply(409, {"error":"Challenge changed. Reload the page."})
            if data["action"] == "submit" and challenges.clock() >= item["closes"]:
                return self.reply(409, {"error":"Weekly submissions are closed."})
            if not VERSIONS.get(data["language"]): return self.reply(400,{"error":data["language"]+" isn't installed on this server"})
            if not LOCAL and not SANDBOX: return self.reply(503,{"error":"An isolated judge is required."})
            if not WORKERS.acquire(timeout=10): return self.reply(503,{"error":"Judge busy, try again"})
            begin=time.monotonic()
            try: result = evaluate(data["language"], data["source"], data["stdin"], data["action"], item["samples"] + item["tests"])
            except subprocess.TimeoutExpired:
                result={"status":"Time limit exceeded","output":"Time limit exceeded."}
            finally: WORKERS.release()
            if data["action"]=="submit":
                cookie=SimpleCookie()
                cookie.load(self.headers.get("Cookie",""))
                try: client=str(uuid.UUID(cookie["club_client"].value))
                except (ValueError,KeyError): client=str(uuid.uuid4())
                portal.submission(item,data,result,round((time.monotonic()-begin)*1000),client)
                return self.reply(200,result,headers={"Set-Cookie":"club_client="+client+"; Max-Age=31536000"+cookie_flags})
        except Invalid as error:
            return self.reply(error.status,{"error":str(error),"field":error.field})
        except (json.JSONDecodeError, UnicodeError, TypeError, KeyError):
            return self.reply(400,{"error":"Invalid request data."})
        except ValueError as error:
            return self.reply(400, {"error":str(error)})
        except subprocess.TimeoutExpired:
            result = {"status": "Time limit exceeded", "output": "The process exceeded its time limit."}
        except OSError as error:
            result = {"status": "Runner error", "output": "The judge could not start this process."}
        self.reply(200, result)


FILES["/markdown.js"]=("markdown.js","text/javascript")
FILES["/admin-reports.js"]=("admin-reports.js","text/javascript")
FILES["/login-ui.js"]=("login-ui.js","text/javascript")
FILES["/admin-session.js"]=("admin-session.js","text/javascript")

if __name__ == "__main__":
    if sys.argv[1:]==["--hash-password"]:
        password=getpass.getpass("Admin password: ")
        if not password: raise SystemExit("Enter a nonempty password.")
        print(auth.password_hash(password))
        sys.exit()
    auth.migrate()
    detect_judge()
    try:
        server = CompilerServer(("127.0.0.1", PORT), Handler)
    except OSError as error:
        if error.errno != errno.EADDRINUSE:
            raise
        raise SystemExit(f"Port {PORT} is already in use. If the compiler is running, open http://{HOST}.")
    challenges.init()
    club_content.init()
    portal.init()
    migrate_roster.run()
    with server:
        print(f"Trusted local code only. Open http://{HOST}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.", flush=True)
