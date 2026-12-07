"""SQLite challenge records and student-facing projections."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from validation import Invalid, check_update
import json
import os
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parent
IST = timezone(timedelta(hours=5, minutes=30))
FILENAMES = {"Python":"main.py", "C":"main.c", "C++":"main.cpp", "Java":"Main.java"}
STARTERS = {"Python":"import sys\n\n# Read input and write your solution here.\n",
            "C":"#include <stdio.h>\n\nint main(void) {\n    // Write your solution here.\n    return 0;\n}\n",
            "C++":"#include <iostream>\n\nint main() {\n    // Write your solution here.\n}\n",
            "Java":"public class Main {\n    public static void main(String[] args) {\n        // Write your solution here.\n    }\n}\n"}
FIELDS = ("title","difficulty","topics","statement","input","output","constraints","explanation","editorial","opens","closes")

@contextmanager
def connection():
    db = sqlite3.connect(os.getenv("CLUB_DB", ROOT / "challenges.sqlite3"))
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout=5000")
    try:
        with db:
            yield db
    finally:
        db.close()

def blank():
    return {**dict.fromkeys(FIELDS, ""), "difficulty":"Beginner", "samples":[["",""]],
            "tests":[["",""]], "starters":STARTERS.copy(), "solutions":dict.fromkeys(FILENAMES,"")}

def clock():
    return datetime.now(IST).strftime("%Y-%m-%dT%H:%M")

def init():
    with connection() as db:
        db.execute("CREATE TABLE IF NOT EXISTS challenges(id INTEGER PRIMARY KEY, version INTEGER NOT NULL, published INTEGER NOT NULL, data TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS lifecycle(kind TEXT,id INTEGER,state TEXT,PRIMARY KEY(kind,id))")
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM challenges LIMIT 1").fetchone(): return
        item = blank()
        item.update(title="Second largest distinct number", topics="Arrays, Sets, Sorting",
                    statement="Find the second largest distinct integer in a list. Count repeated values only once.",
                    input="Read n followed by n space-separated integers.", output="Print the second largest distinct value, or NONE if it does not exist.",
                    constraints="1 ≤ n ≤ 10,000\n−10⁹ ≤ each value ≤ 10⁹", samples=[["5\n3 7 7 2 5","5"]],
                    tests=[["1\n9","NONE"],["4\n2 2 2 2","NONE"],["4\n-9 -1 -3 -1","-3"],["2\n1000000000 -1000000000","-1000000000"]],
                    explanation="The distinct values are 3, 5, and 7. The answer is 5.",
                    editorial="Remove duplicates, sort the remaining values, and take the second from the end. Sorting takes O(n log n) time and O(n) space. A single scan can also track the largest two distinct values.",
                    opens=clock(), closes=(datetime.now(IST)+timedelta(days=7)).strftime("%Y-%m-%dT%H:%M"),
                    solutions={k:(ROOT/"examples"/v).read_text() for k,v in FILENAMES.items()})
        db.execute("INSERT INTO challenges(version,published,data) VALUES(1,1,?)",(json.dumps(item),))

def records():
    with connection() as db:
        return [{**json.loads(r["data"]), "id":r["id"],"version":r["version"],"published":bool(r["published"])}
                for r in db.execute("SELECT * FROM challenges WHERE id NOT IN (SELECT id FROM lifecycle WHERE kind='challenges') ORDER BY id DESC")]

def validated(payload):
    d = blank()
    for k in FIELDS:
        if not isinstance(payload.get(k),str): raise ValueError("Invalid field: "+k)
        limit={"title":120,"difficulty":20,"topics":200,"opens":16,"closes":16}.get(k,20000)
        if len(payload[k])>limit: raise Invalid(f"Use at most {limit} characters.",k)
        d[k]=payload[k].strip()
    if not d["title"]: raise Invalid("Enter a challenge title.","title")
    if d["difficulty"] not in ("Beginner","Easy","Medium","Hard"): raise Invalid("Choose Beginner, Easy, Medium or Hard.","difficulty")
    for k in ("samples","tests"):
        rows=payload.get(k)
        if not isinstance(rows,list) or not all(isinstance(row,list) and len(row)==2 and all(isinstance(x,str) for x in row) for row in rows):
            raise ValueError("Invalid test cases")
        if len(rows)>50: raise Invalid("Use at most 50 cases.",k)
        for i,row in enumerate(rows):
            for j,name in enumerate(("input","output")):
                if len(row[j])>10000: raise Invalid("Use at most 10000 characters.",f"{k}[{i}].{name}")
        d[k]=rows
    for k in ("starters","solutions"):
        if not isinstance(payload.get(k),dict) or not all(isinstance(payload[k].get(lang),str) for lang in FILENAMES): raise ValueError("Invalid code fields")
        for lang in FILENAMES:
            if len(payload[k][lang])>20000: raise Invalid("Code exceeds 20000 characters.",k+"."+lang)
        d[k]={lang:payload[k][lang] for lang in FILENAMES}
    published=payload.get("published") is True
    if published:
        for k in ("opens","closes"):
            try: parsed=datetime.strptime(d[k],"%Y-%m-%dT%H:%M")
            except ValueError: raise Invalid("Enter a valid date and time in IST.",k)
            if parsed.strftime("%Y-%m-%dT%H:%M")!=d[k]: raise Invalid("Invalid date format.",k)
        if d["closes"]<=d["opens"]: raise Invalid("Closing time must follow opening time.","closes")
        for k in ("statement","input","output","editorial"):
            if not d[k]: raise Invalid("Complete this field before publishing.",k)
        if not any(v.strip() for v in d["solutions"].values()): raise Invalid("Add a reference solution.","solutions.Python")
        for k,minimum in (("samples",1),("tests",3)):
            if len(d[k])<minimum: raise Invalid(f"Add at least {minimum} cases.",k)
            for i,(inp,out) in enumerate(d[k]):
                if k=="samples" and not inp.strip(): raise Invalid("Enter sample input.",f"{k}[{i}].input")
                if not out.strip(): raise Invalid("Enter expected output.",f"{k}[{i}].output")
    return d

def save(payload):
    d=validated(payload)
    published=payload.get("published") is True
    with connection() as db:
        args=(int(published),json.dumps(d))
        if payload.get("id") is None:
            return db.execute("INSERT INTO challenges(version,published,data) VALUES(1,?,?)",args).lastrowid
        cur=db.execute("UPDATE challenges SET version=version+1,published=?,data=? WHERE id=? AND version=?",args+(payload["id"],payload.get("version")))
        if not cur.rowcount: check_update(db,"challenges",payload["id"])
        return payload["id"]

def student(item, preview=False):
    closed=item["published"] and clock()>=item["closes"] and not preview
    result={k:item[k] for k in ("id","version","title","difficulty","topics","statement","input","output","constraints","samples","explanation","starters","opens","closes")}
    result.update(closed=closed, preview=preview)
    if closed: result.update(editorial=item["editorial"],solutions=item["solutions"])
    return result

def current(items):
    return max((i for i in items if i["published"] and i["opens"]<=clock()),key=lambda i:(i["opens"],i["id"]),default=None)
