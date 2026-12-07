import os
import tempfile
import unittest
from unittest.mock import patch
import admin_security as auth
import challenges
import club_content

class AdminTest(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env=patch.dict(os.environ,CLUB_DB=folder.name+'/test.db',ADMIN_USER='editor',ADMIN_PASSWORD_HASH=auth.password_hash('test'))
        env.start()
        self.addCleanup(env.stop)
        auth.migrate()
        challenges.init()
        club_content.init()

    def test_session(self):
        code,token=auth.login(dict(username='editor',password='test'),'local')
        self.assertEqual(code,200)
        self.assertTrue(auth.session('club_admin='+token)['csrf'])
        self.assertIsNone(auth.session('club_admin=unknown'))

    def test_throttle(self):
        for _ in range(5):
            self.assertEqual(auth.login(dict(username='editor',password='wrong'),'local')[0],401)
        self.assertEqual(auth.login(dict(username='editor',password='test'),'local')[0],429)

    def test_fields(self):
        from validation import Invalid
        item=challenges.records()[0]
        item['tests'][2][1]=' '
        with self.assertRaises(Invalid) as failure: challenges.save(item)
        self.assertEqual(failure.exception.field,'tests[2].output')

    def test_public_content(self):
        club_content.save(dict(kind='events',title='Test',type='Talk',start='2026-12-12',text='Details',published=True))
        self.assertEqual(club_content.public_events()[0]['ranges'],[['2026-12-12']])
        self.assertEqual(club_content.formatted('**Club**\nline\n\n<script>'),'<p><strong>Club</strong><br>line</p><p>&lt;script&gt;</p>')
