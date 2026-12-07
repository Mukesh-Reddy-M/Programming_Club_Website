import base64
import binascii
import re
import secrets
import time
from challenges import ROOT, connection, clock
from validation import Invalid

TYPES={'png':'image/png','jpg':'image/jpeg','webp':'image/webp'}

def upload(data):
    raw=data.get('image')
    if not isinstance(raw,str) or len(raw)>4*1024*1024: raise Invalid('Choose an image up to 3 MB.')
    try: image=base64.b64decode(raw,validate=True)
    except (ValueError,binascii.Error): raise Invalid('Invalid image data.')
    if image.startswith(b'\x89PNG\r\n\x1a\n') and image[12:16]==b'IHDR': ext='png'
    elif image.startswith(b'\xff\xd8\xff') and image.endswith(b'\xff\xd9'): ext='jpg'
    elif image[:4]==b'RIFF' and image[8:12]==b'WEBP': ext='webp'
    else: raise Invalid('Choose a PNG, JPEG or WebP image.')
    name=secrets.token_hex(16)+'.'+ext
    directory=ROOT/'assets/events/uploads'
    directory.mkdir(exist_ok=True)
    (directory/name).write_bytes(image)
    with connection() as db: db.execute('INSERT INTO uploads VALUES(?,?)',(name,TYPES[ext]))
    return '/assets/events/uploads/'+name

def register(data, ip):
    if data.get('website'): raise Invalid('Registration could not be accepted.')
    values=[]
    for field,limit in [('name',100),('email',254),('roll_no',50)]:
        value=data.get(field)
        if not isinstance(value,str) or not 0<len(value.strip())<=limit: raise Invalid('Check '+field,field)
        values.append(value.strip())
    if not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',values[1]): raise Invalid('Enter a valid email.','email')
    ident=data.get('event_id')
    if type(ident)!=int: raise Invalid('Invalid event.')
    import json
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM registration_attempts WHERE at<?',(time.time()-900,))
        if db.execute('SELECT count(*) FROM registration_attempts WHERE ip=?',(ip,)).fetchone()[0]>=10: raise Invalid('Please try again later.',status=429)
        db.execute('INSERT INTO registration_attempts VALUES(?,?)',(ip,time.time()))
        db.commit()
        db.execute('BEGIN IMMEDIATE')
        row=db.execute("SELECT data FROM club_content WHERE id=? AND kind='events' AND published=1",(ident,)).fetchone()
        event=json.loads(row[0]) if row else {}
        if not event.get('registration') or (event.get('deadline') or '9999')<=clock() or (event.get('end') or event.get('start') or '9999')<clock()[:10]: raise Invalid('Registration is closed.')
        if db.execute('SELECT 1 FROM registrations WHERE event_id=? AND email=?',(ident,values[1])).fetchone(): raise Invalid('This email is already registered.')
        if event.get('capacity') and db.execute('SELECT count(*) FROM registrations WHERE event_id=?',(ident,)).fetchone()[0]>=event['capacity']: raise Invalid('This event is full.')
        db.execute('INSERT INTO registrations(event_id,name,email,roll_no,created_at) VALUES(?,?,?,?,?)',(ident,*values,int(time.time())))
