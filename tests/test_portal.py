"""Exercise public and authenticated HTTP workflows against a disposable database."""
import http.client
import json
import os
import sqlite3
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch
import admin_security as auth
import challenges
import club_content
import event_admin
import migrate_roster
import portal
import server
from validation import Invalid

class PortalFlows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        cls.env=patch.dict(os.environ, CLUB_DB=cls.tmp.name+'/club.db',ADMIN_USER='editor',ADMIN_PASSWORD_HASH=auth.password_hash('fixture'))
        cls.env.start()
        challenges.init()
        auth.migrate()
        club_content.init()
        portal.init()
        migrate_roster.run()
        cls.http=server.CompilerServer(('127.0.0.1',0),server.Handler)
        cls.host='127.0.0.1:'+str(cls.http.server_port)
        cls.config=patch.multiple(server,HOST=cls.host,ORIGIN='http://'+cls.host,LOCAL=True)
        cls.config.start()
        server.detect_judge()
        threading.Thread(target=cls.http.serve_forever,daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.config.stop()
        cls.env.stop()
        cls.tmp.cleanup()

    def req(self,path,data=None,headers=None):
        c=http.client.HTTPConnection(self.host,timeout=40)
        c.request('GET' if data is None else 'POST',path,None if data is None else json.dumps(data),
                  {'Origin':'http://'+self.host,'Content-Type':'application/json',**(headers or {})})
        response=c.getresponse()
        body=response.read()
        if body and response.getheader('Content-Type')=='application/json':body=json.loads(body)
        c.close()
        return response.status,body,dict(response.getheaders())

    def session(self):
        status,_,headers=self.req('/api/admin/login',dict(username='editor',password='fixture'))
        self.assertEqual(status,200)
        cookie=headers['Set-Cookie']
        for flag in ('HttpOnly','SameSite=Strict','Path=/'):self.assertIn(flag,cookie)
        h={'Cookie':cookie.split(';')[0]}
        h['X-CSRF-Token']=self.req('/api/admin/session',headers=h)[1]['csrf']
        return h

    def test_access(self):
        for path in [p for p in server.FILES if p.startswith('/admin')]+['/?preview=1']:
            self.assertEqual(self.req(path)[0],303,path)
        for path in ('/api/admin','/api/admin/content','/api/admin/session','/api/admin/inventory','/api/admin/submissions','/api/admin/activity','/api/admin/registrations','/api/admin/backup','/api/admin/attention','/api/challenge?preview=1','/examples?preview=1'):
            self.assertEqual(self.req(path)[0],401,path)
        h=self.session()
        self.assertEqual(self.req('/api/admin/manage',{},dict(h,**{'X-CSRF-Token':'invalid'}))[0],403)
        self.assertEqual(self.req('/api/admin/logout',{},h)[0],200)
        self.assertEqual(self.req('/api/admin/session',headers=h)[0],401)

    def test_events(self):
        h=self.session()
        event=dict(kind='events',title='Club talk',type='Talk',text='Demo',start='2099-01-01',registration=True,capacity=1,published=True)
        status,result,_=self.req('/api/admin/content',event,h)
        self.assertEqual(status,200,result)
        ident=result['id']
        person=dict(event_id=ident,name='Student',email='a@example.org',roll_no='10')
        self.assertEqual(self.req('/api/events/register',person)[0],201)
        self.assertIn('already',self.req('/api/events/register',person)[1]['error'])
        self.assertIn('full',self.req('/api/events/register',dict(person,email='b@example.org'))[1]['error'])
        for version,op in enumerate(('trash','restore'),1):
            self.assertEqual(self.req('/api/admin/manage',dict(kind='events',id=ident,version=version,action=op),h)[0],200)
            self.assertFalse(any(e['event_id']==ident for e in self.req('/api/events')[1]))
        self.assertEqual(self.req('/api/admin/content',dict(event,id=ident,version=1),h)[0],409)
        self.assertEqual(self.req('/api/admin/content',dict(event,id=999999,version=1),h)[0],404)
        self.assertEqual(self.req('/api/admin/upload',{'image':'ZmFrZQ=='},h)[0],400)
        with self.assertRaises(Invalid):event_admin.upload({'image':'x'*4194305})
        self.assertIn(b"'=1",portal.export_csv([{'name':'=1'}]))
        path=Path(self.tmp.name)/'download.db'
        path.write_bytes(self.req('/api/admin/backup',headers=h)[1])
        with sqlite3.connect(path) as db:self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0],'ok')
        self.assertTrue(list(Path(self.tmp.name).glob('*.pre-admin-*')))
        roster=self.req('/api/team')[1]
        migrate_roster.run()
        self.assertEqual(roster,self.req('/api/team')[1])

    def test_reference(self):
        h=self.session()
        item=challenges.records()[0]
        item.pop('id')
        item['solutions']={k:'' for k in challenges.FILENAMES}
        item['solutions']['Python']='print(0)'
        self.assertFalse(self.req('/api/admin/validate',item,h)[1]['passed'])
        self.assertEqual(self.req('/api/admin',item,h)[0],400)
        item['solutions']['Python']=(challenges.ROOT/'examples/main.py').read_text()
        self.assertTrue(self.req('/api/admin/validate',item,h)[1]['passed'])
        self.assertEqual(self.req('/api/admin',item,h)[0],200)
        for k,v in [('title','T'*121),('opens','invalid'),('samples',[['','']])]:
            status,err,_=self.req('/api/admin',dict(item,**{k:v}),h)
            self.assertEqual(status,400)
            self.assertTrue(err['field'].startswith(k))

    def test_concurrency(self):
        item=challenges.records()[0]
        result=[]
        t=threading.Thread(target=lambda:result.append(self.req('/execute',dict(id=item['id'],version=item['version'],language='Python',action='submit',stdin='',source='while True: pass'))))
        t.start()
        time.sleep(.3)
        start=time.monotonic()
        self.assertEqual(self.req('/problems')[0],200)
        self.assertLess(time.monotonic()-start,2)
        t.join(10)
        self.assertEqual(result[0][1]['status'],'Time limit exceeded')
