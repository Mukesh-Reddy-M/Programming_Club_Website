"""Idempotent import of the original event archive and team."""
import json
import challenges, club_content
from admin_security import migrate
from challenges import ROOT, connection

def run():
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM schema_version WHERE version=2').fetchone(): return
        for kind in ('events','team'):
            for order,row in enumerate(json.loads((ROOT/('legacy-'+kind+'.json')).read_text())):
                if kind=='events':
                    ranges=row['ranges']
                    row.update(slug=row.pop('id'),start=ranges[0][0] if ranges else '',end=ranges[-1][-1] if ranges else '',link='')
                else: row.update(title=row['name'],order=order)
                db.execute('INSERT INTO club_content(kind,version,published,data) VALUES(?,1,1,?)',(kind,json.dumps(row)))
        db.execute('INSERT INTO schema_version VALUES(2)')

if __name__=='__main__':
    migrate()
    challenges.init()
    club_content.init()
    run()
