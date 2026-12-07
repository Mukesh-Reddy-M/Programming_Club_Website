"""Persistent admin-authored events and announcements, using the club database."""
from validation import Invalid, check_update
import re
from datetime import date
from html import escape
import json
from urllib.parse import urlsplit
from challenges import connection

KINDS = ("events", "announcements","team")
TYPES = ("Workshop", "Hackathon", "Contest", "Talk", "Social", "Festival", "Challenge","Championship")

def init():
    with connection() as db:
        db.execute("CREATE TABLE IF NOT EXISTS club_content (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, version INTEGER NOT NULL, published INTEGER NOT NULL, data TEXT NOT NULL)")

def records(kind, public=False):
    if kind not in KINDS:
        raise ValueError("Unknown content section.")
    with connection() as db:
        rows = db.execute("SELECT * FROM club_content WHERE kind=? AND id NOT IN (SELECT id FROM lifecycle WHERE kind=club_content.kind) ORDER BY id DESC", (kind,)).fetchall()
    return [{**json.loads(r["data"]), "id": r["id"], "version": r["version"], "published": bool(r["published"])}
            for r in rows if not public or r["published"]]

def save(payload):
    kind = payload.get("kind")
    if kind not in KINDS or type(payload.get("published")) is not bool:
        raise ValueError("Invalid content section or publish state.")
    fields = ("title", "text", "link") + (("type", "start", "end", "hours", "venue") if kind == "events" else ())
    data = {}
    for key in fields:
        value = payload.get(key, "")
        if not isinstance(value, str) or len(value) > (12000 if key == "text" else 500):
            raise ValueError("Invalid or too long: " + key)
        data[key] = value.strip()
    if not data["title"]:
        raise ValueError("Please enter a title.")
    if data["link"]:
        url = urlsplit(data["link"])
        if url.scheme not in ("http", "https") or not url.netloc:
            raise ValueError("Links must be complete http:// or https:// URLs.")
    if kind=="team":
        for k in ("role","domains","group"):
            v=payload.get(k,"")
            if not isinstance(v,str) or len(v)>150: raise Invalid("Invalid "+k,k)
            data[k]=v
        if data["group"] not in ("core","leads"): raise Invalid("Choose core or leads.","group")
        data["name"]=data["title"]
        data["order"]=payload.get("order",0)
        if type(data["order"])!=int or abs(data["order"])>100000: raise Invalid("Invalid display order.")
        socials=payload.get("socials",{})
        if not isinstance(socials,dict) or any(k not in ("LinkedIn","GitHub","Instagram") or not isinstance(v,str) or len(v)>500 or not v.startswith("https://") for k,v in socials.items()): raise Invalid("Use HTTPS profile links.")
        data["socials"]=socials
    if kind in ("events","team"):
        key="poster" if kind=="events" else "photo"
        image=payload.get(key,"")
        if not isinstance(image,str): raise Invalid("Invalid image.")
        if image.startswith("/assets/events/uploads/"):
            with connection() as db:
                if not db.execute("SELECT 1 FROM uploads WHERE filename=?",(image.split("/")[-1],)).fetchone() or image!="/assets/events/uploads/"+image.split("/")[-1]: raise Invalid("Unknown image.")
        elif image and image not in ("techfest.jpg","100-days.png","udbhav.png","web-builders.png","odyssey.png"): raise Invalid("Unknown image.")
        data[key]=image
    if kind=="events":
        data["registration"]=payload.get("registration",False)
        data["capacity"]=payload.get("capacity",0)
        data["deadline"]=payload.get("deadline","")
        if type(data["registration"])!=bool or type(data["capacity"])!=int or not 0<=data["capacity"]<=100000: raise Invalid("Enter a valid capacity.")
        if data["deadline"]:
            from datetime import datetime
            try: datetime.strptime(data["deadline"],"%Y-%m-%dT%H:%M")
            except (TypeError,ValueError): raise Invalid("Enter a valid registration deadline.")
    if kind == "events":
        if data["type"] not in TYPES:
            raise ValueError("Choose an event type.")
        for key in ("start", "end"):
            if data[key]:
                try:
                    parsed = date.fromisoformat(data[key])
                    if not 2020 <= parsed.year <= 2100: raise Invalid("Use a year from 2020 through 2100.",key)
                    if parsed.isoformat() != data[key]:
                        raise ValueError()
                except Invalid: raise
                except ValueError: raise Invalid("Use YYYY-MM-DD for event dates.",key)
        if data["end"] and (not data["start"] or data["end"] < data["start"]):
            raise ValueError("The end date must be on or after the start date.")
        if payload["published"] and not data["start"] and not payload.get("id"):
            raise ValueError("An event needs a start date before publishing.")
    if kind!="team" and payload["published"] and not data["text"]:
        raise ValueError("Add a description before publishing.")
    with connection() as db:
        if payload.get("id") is None:
            return db.execute("INSERT INTO club_content(kind,version,published,data) VALUES (?,1,?,?)",
                              (kind, payload["published"], json.dumps(data))).lastrowid
        if type(payload.get("id")) is not int or type(payload.get("version")) is not int:
            raise ValueError("Invalid record version.")
        if kind=="events":
            old=db.execute("SELECT data FROM club_content WHERE kind=? AND id=?",(kind,payload["id"])).fetchone()
            if old:
                previous=json.loads(old[0])
                for key in ("slug","timing","archived","year","winner","prefix","source"):
                    if key in previous: data[key]=previous[key]
                if previous.get("start")==data["start"] and previous.get("end")==data["end"] and "ranges" in previous:
                    data["ranges"]=previous["ranges"]
                if payload["published"] and not data["start"] and not previous.get("timing"): raise Invalid("Enter a start date.","start")
        result = db.execute("UPDATE club_content SET version=version+1,published=?,data=? WHERE id=? AND kind=? AND version=?",
                            (payload["published"], json.dumps(data), payload["id"], kind, payload["version"]))
        if result.rowcount != 1:
            check_update(db,"club_content",payload["id"])
        return payload["id"]

def public_events():
    return [{**r, "event_id":r["id"], "id": r.get("slug") or "club-" + str(r["id"]), "ranges": r.get("ranges",[[r["start"], r["end"]] if r["end"] else [r["start"]]]),
             "registerUrl": r["link"]} for r in records("events", True)]

def formatted(text):
    def inline(line):
        chunks=[]
        pos=0
        for match in re.finditer(r"\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^]\n]+)\]\((https://[^\s()<>]+)\)",line):
            chunks.append(escape(line[pos:match.start()]))
            bold,italic,label,url=match.groups()
            if bold: chunks.append('<strong>'+escape(bold)+'</strong>')
            elif italic: chunks.append('<em>'+escape(italic)+'</em>')
            else: chunks.append('<a href="'+escape(url,quote=True)+'">'+escape(label)+'</a>')
            pos=match.end()
        return ''.join(chunks)+escape(line[pos:])
    return ''.join('<p>'+'<br>'.join(inline(line) for line in part.splitlines())+'</p>' for part in re.split(r"\n\s*\n",text.replace('\r\n','\n')))

def announcements_html():
    items = records("announcements", True)
    if not items:
        return ""
    cards = []
    for item in items:
        link = '<a href="' + escape(item["link"], quote=True) + '">Learn more →</a>' if item["link"] else ""
        cards.append('<article class="club-announcement"><h3>' + escape(item["title"]) + '</h3>' + formatted(item["text"]) + link + '</article>')
    return '<section id="announcements"><p class="eyebrow">// announcements</p><h2>Club noticeboard<span>.</span></h2>' + ''.join(cards) + '</section>'
