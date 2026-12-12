import pathlib
import tempfile
import unittest
from unittest.mock import patch
from storage import Storage, allocated

class StorageTest(unittest.TestCase):
    def test_27_builds_keep_active_previous_and_referenced(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            data=root/'data'; data.mkdir(); (data/'.connect-hub-owned').touch()
            releases=root/'releases'; releases.mkdir()
            for i in range(27):
                p=releases/f'{i:040x}';p.mkdir()
                (p/'BUILD.json').write_text('{}');(p/'connect-hub').write_text('binary')
            current=releases/f'{26:040x}';previous=releases/f'{25:040x}';running=releases/f'{24:040x}'
            (root/'current').symlink_to(current);(root/'previous').symlink_to(previous)
            s=Storage(root,data,root/'logs')
            with patch('storage.references',side_effect=lambda paths: {running} if running in paths else set()), patch('storage.os.geteuid',return_value=1000):
                self.assertEqual(len(s.plan()[3]),24)
                s.clean()
            self.assertEqual(set(releases.iterdir()),{current,previous,running})
    def test_no_previous_no_delete(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp); data=root/'data';data.mkdir();(data/'.connect-hub-owned').touch()
            (root/'releases').mkdir()
            with patch('storage.references',return_value=set()):
                self.assertEqual(Storage(root,data,root/'logs').plan()[3],[])
    def test_hardlink_no_double_count(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);a=root/'a';b=root/'b';a.write_bytes(b'x'*8192);b.hardlink_to(a)
            seen=set();self.assertGreater(allocated(a,seen),0);self.assertEqual(allocated(b,seen),0)
    def test_seal_keeps_valid_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);data=root/'data';data.mkdir();(data/'.connect-hub-owned').touch()
            backup=root/'backups'/'20261212T040000Z-1';(backup/'data').mkdir(parents=True)
            (backup/'data'/'.connect-hub-owned').touch();(backup/'previous-release').write_text('old')
            Storage(root,data,root/'logs').seal(backup)
            self.assertFalse(backup.exists());self.assertTrue(backup.with_suffix('.tar.gz').exists())

    def test_snapshot_sqlite_round_trip_and_preserves_manual_backup(self):
        import sqlite3,tarfile
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);data=root/'data';data.mkdir();(data/'.connect-hub-owned').touch()
            releases=root/'releases';releases.mkdir()
            db=data/'connect-hub.db'
            with sqlite3.connect(db) as conn:
                conn.execute('create table links (id text)')
                conn.execute("insert into links values ('test-client')")
            s=Storage(root,data,root/'logs')
            manual=root/'backups'/'manual.tar.gz';manual.parent.mkdir();manual.write_bytes(b'manual')
            s.snapshot()
            archives=[p for p in manual.parent.glob('*.tar.gz') if p!=manual]
            self.assertEqual(len(archives),1)
            with tarfile.open(archives[0]) as archive:
                restored=root/'restored.db'
                restored.write_bytes(archive.extractfile('data/connect-hub.db').read())
                with sqlite3.connect(restored) as conn:
                    self.assertEqual(conn.execute('select id from links').fetchone()[0],'test-client')
            with patch('storage.references',return_value=set()),patch('storage.os.geteuid',return_value=1000):
                s.clean()
            self.assertTrue(manual.exists())
            self.assertTrue(archives[0].exists())
