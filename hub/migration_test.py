import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import migration as m


class Migration(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name)
        db = data/'connect-hub.db'
        old = data/'old'/'x-ui.db'
        old.parent.mkdir()
        (data/'initial-access.txt').write_text('URL=https://example.com:31000/\n')
        for path,port in [(db,31000),(old,31001)]:
            with sqlite3.connect(path) as con:
                con.executescript("""
                    create table users(id integer);
                    insert into users values (1);
                    create table settings(key text,value text);
                    create table inbounds(port int,protocol text, settings text, stream_settings text,enable int);
                    create table client_traffics(email text, up int,down int);
                    insert into client_traffics values ('test',101,202);
                    insert into inbounds values (31002,'vless','{"clients":[{"id":"fixed","subId":"same"}]}','{}',1);
                """)
                con.execute('insert into settings values (?,?)',('webPort',str(port)))
            con.close()
        for mock in [patch.multiple(m,DATA=data,DB=db,OLD=old,ROOT=data/'migration'),
                     patch.object(m,'state',side_effect=lambda u,p:dict(ActiveState='active',UnitFileState='enabled',DropInPaths='')[p]),
                     patch.object(m.subprocess,'check_output',return_value='3.11.0'),
                     patch.object(m,'system'),patch.object(m,'health')]:
            mock.start()
            self.addCleanup(mock.stop)
        self.original = old.read_bytes()

    def tearDown(self):
        self.assertEqual(self.original,m.OLD.read_bytes())

    def test_roundtrip(self):
        m.run('local')
        self.assertEqual(m.history()[0]['status'],'verified')
        with m.read(m.DB) as db:
            self.assertEqual(db.execute('select * from client_traffics').fetchone(),('test',101,202))
            self.assertEqual(json.loads(db.execute('select settings from inbounds').fetchone()[0])['clients'][0],dict(id='fixed',subId='same'))
        self.assertEqual(m.inspect(m.DB)['ports'][0],31001)
        m.run('rollback')
        self.assertEqual(m.inspect(m.DB)['ports'][0],31000)
        m.system.assert_any_call('enable',m.SOURCE)
        m.system.assert_any_call('start',m.SOURCE)

    def test_unhealthy(self):
        m.health.side_effect=m.Blocked('unavailable')
        with self.assertRaises(m.Blocked):
            m.run('local')
        self.assertEqual(m.history()[0]['status'],'rolled-back')
        self.assertEqual(m.inspect(m.DB)['ports'][0],31000)
        m.system.assert_any_call('start',m.SOURCE)

    def test_incompatible(self):
        with sqlite3.connect(m.OLD) as db:
            db.execute('alter table inbounds add column future text')
        db.close()
        self.original=m.OLD.read_bytes()
        with self.assertRaises(m.Blocked):
            m.run('local')
        m.system.assert_not_called()
