from html import escape
from pathlib import Path

TEMPLATE = Path(__file__).with_name("problems.html")

def available(records, now):
    return sorted((r for r in records if r["published"] and r["opens"] <= now),
                  key=lambda r: (r["opens"], r["id"]), reverse=True)

def render(records, now):
    sections = []
    for closed, heading in ((False, "Open challenges"), (True, "Closed challenges")):
        rows = []
        for r in records:
            if (r["closes"] <= now) != closed:
                continue
            title = escape(r["title"])
            difficulty = escape(r["difficulty"])
            deadline = escape(r["closes"].replace("T", " "))
            label = "Closed" if closed else "Closes"
            rows.append(f'<a class="problem-row" href="/?id={int(r["id"])}">'
                        f'<div><h3>{title}</h3><small>{label} {deadline} IST</small></div>'
                        f'<span class="badge">{difficulty}</span><span aria-hidden="true">↗</span></a>')
        if rows:
            sections.append(f'<section><h2>{heading}</h2>{"".join(rows)}</section>')
    content = "".join(sections) or "<p>No published problems are available yet.</p>"
    return TEMPLATE.read_text().replace("<!-- problems -->", content).encode()
