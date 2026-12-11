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

    def test_preflight_reads_actual_source_and_omits_only_counters(self):
        result = m.preflight()
        self.assertTrue(result['present']['inbounds'])
        self.assertTrue(result['present']['clients'])
        self.assertTrue(result['present']['statistics'])
        self.assertFalse(result['present']['reality'])
        m.run('local', include_statistics=False)
        with m.read(m.DB) as db:
            self.assertEqual(db.execute('select * from client_traffics').fetchone(),('test',0,0))
            self.assertEqual(json.loads(db.execute('select settings from inbounds').fetchone()[0])['clients'][0]['id'],'fixed')
        m.run('rollback')
        self.assertEqual(m.inspect(m.DB)['ports'][0],31000)

    def test_selective_limits_expiry_and_template(self):
        for path in (m.OLD,m.DB):
            with sqlite3.connect(path) as db:
                db.execute("alter table inbounds add column total integer default 123")
                db.execute("alter table inbounds add column expiry_time integer default 456")
                db.execute("insert into settings values (?,?)",('xrayTemplateConfig',json.dumps({'outbounds':[{'tag':'legacy' if path==m.OLD else 'direct'}]})))
                db.execute("update inbounds set settings=?", (json.dumps({'clients':[{'id':'fixed','subId':'same','expiryTime':456,'totalGB':123}]}),))
        self.original=m.OLD.read_bytes()
        m.run('local', omitted=('limits','expiry','outbounds','routing','dns'))
        with m.read(m.DB) as db:
            row=db.execute('select total,expiry_time,settings from inbounds').fetchone()
            self.assertEqual(row[:2],(0,0))
            self.assertEqual(json.loads(row[2])['clients'][0],dict(id='fixed',subId='same',expiryTime=0,totalGB=0))
            self.assertEqual(json.loads(db.execute("select value from settings where key='xrayTemplateConfig'").fetchone()[0])['outbounds'][0]['tag'],'direct')
        m.run('rollback')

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

    def test_backup_import_and_token_reuse(self):
        import io
        from types import SimpleNamespace
        with patch.object(m.sys,'stdin',SimpleNamespace(buffer=io.BytesIO(self.original))):
            token=m.run('preview')['token']
        job=m.ROOT/token
        with patch.object(m,'OLD',m.DATA/'absent.db'), patch.object(m,'state',side_effect=lambda u,p:'active' if u==m.HUB else 'inactive'):
            m.run('import',job)
            self.assertEqual(m.inspect(m.DB)['ports'][0],31001)
            self.assertFalse((job/'upload.db').exists())
            m.run('rollback')
            with self.assertRaises(m.Blocked):
                m.run('import',job)
        self.assertEqual(m.inspect(m.DB)['ports'][0],31000)

    def test_changed_client_rollback(self):
        def change(_):
            with sqlite3.connect(m.DB) as db:
                db.execute("update client_traffics set email='changed'")
            db.close()
        m.health.side_effect=change
        with self.assertRaisesRegex(m.Blocked,'client_traffics'):
            m.run('local')
        self.assertEqual(m.history()[0]['status'],'rolled-back')
        self.assertEqual(m.inspect(m.DB)['ports'][0],31000)

    def test_unrecognized_trigger(self):
        with sqlite3.connect(m.OLD) as db:
            db.execute('create trigger snapshot_revision_clients_update after update on users begin delete from users; end')
        db.close()
        self.original=m.OLD.read_bytes()
        with self.assertRaises(m.Blocked):
            m.run('local')
        m.system.assert_not_called()
