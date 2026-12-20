import io
import pathlib
import struct
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import core_updates

class CoreUpdateTests(unittest.TestCase):
    def test_original_update_cannot_replace_connect_variant(self):
        import json
        with tempfile.TemporaryDirectory() as tmp:
            prefix = pathlib.Path(tmp) / 'prefix'
            data = pathlib.Path(tmp) / 'data'
            data.mkdir()
            (data / '.connect-hub-owned').touch()
            target = prefix / 'releases' / 'rev'
            binary = target / 'bin' / 'sudoku-linux-amd64'
            binary.parent.mkdir(parents=True)
            binary.write_bytes(b'current binary')
            (prefix / 'current').symlink_to(target)
            (target / 'BUILD.json').write_text(json.dumps({'dependencies': {'sudoku': {'amd64': {'url': 'https://github.com/sanderstripa/sudoku-ui/releases/download/core-v0.7.1/sudoku-core-linux-amd64.tar.gz'}}}}))
            with patch.object(core_updates, 'PREFIX', prefix), patch.object(core_updates, 'DATA', data), patch.object(core_updates, 'ARCH', 'amd64'), patch.object(core_updates.os, 'geteuid', return_value=0), patch.object(core_updates, 'catalog') as catalog:
                self.assertEqual(core_updates.install('sudoku-original', 'v0.5.2-2'), 1)
                catalog.assert_not_called()
            self.assertEqual(binary.read_bytes(), b'current binary')
            self.assertRegex(json.loads((prefix/'core-update-state.json').read_text())['error'], 'variant|provenance')

    def test_elf_machine(self):
        with tempfile.TemporaryDirectory() as tmp:
            binary = pathlib.Path(tmp) / 'binary'
            header = bytearray(64)
            header[:6] = b'\x7fELF\x02\x01'
            struct.pack_into('<H', header, 18, 62)
            binary.write_bytes(header)
            core_updates.validate_elf(binary, 'amd64')
            with self.assertRaises(RuntimeError):
                core_updates.validate_elf(binary, 'arm64')

    def test_extract_only_named_regular_binary(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = pathlib.Path(tmp) / 'archive.tar.gz'
            destination = pathlib.Path(tmp) / 'candidate'
            header = bytearray(64)
            header[:6] = b'\x7fELF\x02\x01'
            struct.pack_into('<H', header, 18, 62)
            with tarfile.open(archive, 'w:gz') as tar:
                file = tarfile.TarInfo('some/sudoku')
                file.size = len(header)
                tar.addfile(file, io.BytesIO(header))
                bad = tarfile.TarInfo('../../outside')
                bad.size = 1
                tar.addfile(bad, io.BytesIO(b'x'))
            with patch.object(core_updates, 'ARCH', 'amd64'):
                core_updates.extract(archive, destination, 'sudoku')
            self.assertEqual(destination.read_bytes(), header)
            self.assertFalse((pathlib.Path(tmp).parent / 'outside').exists())

    def test_mtg_failed_health_restores_binary_and_metadata(self):
        import hashlib
        import json
        import os
        from contextlib import ExitStack
        with tempfile.TemporaryDirectory() as tmp:
            prefix = pathlib.Path(tmp) / 'prefix'
            data = pathlib.Path(tmp) / 'data'
            data.mkdir()
            (data / '.connect-hub-owned').touch()
            target = prefix / 'releases' / 'rev'
            binary = target / 'bin' / 'mtg-linux-amd64'
            binary.parent.mkdir(parents=True)
            (prefix / 'current').symlink_to(target)
            prefix.joinpath('storage.lock').touch()
            binary.write_bytes(b'old executable')
            config = binary.parent / 'mtproto' / 'mtg-1.toml'
            config.parent.mkdir()
            config.write_text('fixture configuration')
            config.chmod(0o640)
            checked = []
            def candidate_run(args, timeout=30):
                if 'access' in args:
                    copy = pathlib.Path(args[-1])
                    self.assertNotEqual(config, copy)
                    self.assertEqual(copy.read_text(), config.read_text())
                    self.assertEqual(copy.stat().st_mode & 0o777, 0o600)
                    checked.append(copy)
                return '1.17.0'
            old_marker = binary.with_name('mtg.independent.json')
            old_marker.write_text('{"version":"v1.16.1"}')
            header = bytearray(64)
            header[:6] = b'\x7fELF\x02\x01'
            struct.pack_into('<H', header, 18, 62)
            stream = io.BytesIO()
            with tarfile.open(fileobj=stream, mode='w:gz') as archive:
                file = tarfile.TarInfo('mtg-multi')
                file.size = len(header)
                archive.addfile(file, io.BytesIO(header))
            raw = stream.getvalue()
            candidate = {'version': 'v1.17.0', 'url': 'fixture', 'sha256': hashlib.sha256(raw).hexdigest()}
            with ExitStack() as stack:
                for key, value in [('PREFIX',prefix), ('DATA',data), ('ARCH','amd64')]:
                    stack.enter_context(patch.object(core_updates,key,value))
                stack.enter_context(patch.object(core_updates.os,'geteuid',return_value=0))
                stack.enter_context(patch.object(core_updates.os,'chown'))
                stack.enter_context(patch.object(core_updates,'catalog',return_value=[candidate]))
                stack.enter_context(patch.object(core_updates,'request',return_value=io.BytesIO(raw)))
                stack.enter_context(patch.object(core_updates,'run',side_effect=candidate_run))
                stack.enter_context(patch.object(core_updates.pwd,'getpwnam',return_value=type('Account',(),{'pw_uid':1000,'pw_gid':1000})()))
                stack.enter_context(patch.object(core_updates,'listeners',return_value={'127.0.0.1:12345'}))
                stack.enter_context(patch.object(core_updates,'verify_listeners'))
                stack.enter_context(patch.object(core_updates,'health',side_effect=[RuntimeError('failed startup'), None]))
                stack.enter_context(patch.object(core_updates.subprocess,'run'))
                result = core_updates.install('mtg','v1.17.0')
            self.assertEqual(result,1)
            self.assertEqual(len(checked),1)
            self.assertEqual(config.stat().st_mode & 0o777,0o640)
            self.assertEqual(binary.read_bytes(),b'old executable')
            self.assertEqual(json.loads(old_marker.read_text())['version'],'v1.16.1')
            self.assertEqual(json.loads((prefix/'core-update-state.json').read_text())['state'],'failed')

    def test_sudoku_controller_rotation_does_not_hide_client_listener(self):
        import json
        with tempfile.TemporaryDirectory() as tmp:
            data = pathlib.Path(tmp)
            folder = data / 'integrations' / 'native-sudoku' / '1'
            folder.mkdir(parents=True)
            config = folder / 'server.json'
            def snapshot(api_port):
                config.write_text(json.dumps({'external_controller': f'127.0.0.1:{api_port}'}))
                return '\n'.join(f'LISTEN 0 128 127.0.0.1:{port} 0.0.0.0:* users:(("sudoku-linux-amd64",pid=12,fd=7))' for port in [9443,api_port])
            with patch.object(core_updates, 'DATA', data), patch.object(core_updates, 'run') as run:
                run.return_value = snapshot(50001)
                expected = core_updates.listeners('sudoku')
                self.assertEqual(expected, {'127.0.0.1:9443'})
                run.return_value = snapshot(50002)
                core_updates.verify_listeners('sudoku', expected)
                run.return_value = run.return_value.splitlines()[-1]
                with patch.object(core_updates.time, 'sleep'), self.assertRaises(RuntimeError):
                    core_updates.verify_listeners('sudoku', expected)

    def test_mtg_management_port_rotation_does_not_hide_client_listener(self):
        with tempfile.TemporaryDirectory() as tmp:
            prefix = pathlib.Path(tmp)
            folder = prefix / 'current' / 'bin' / 'mtproto'
            folder.mkdir(parents=True)
            config = folder / 'mtg-1.toml'
            def snapshot(api_port):
                config.write_text(f'bind-to = "127.0.0.1:9443"\napi-bind-to = "127.0.0.1:{api_port}"\n[secrets]\n')
                return '\n'.join(f'LISTEN 0 128 127.0.0.1:{port} 0.0.0.0:* users:(("mtg-linux-amd64",pid=12,fd=7))' for port in [9443,api_port])
            with patch.object(core_updates, 'PREFIX', prefix), patch.object(core_updates, 'run') as run:
                run.return_value = snapshot(50001)
                expected = core_updates.listeners('mtg')
                self.assertEqual(expected, {'127.0.0.1:9443'})
                run.return_value = snapshot(50002)
                core_updates.verify_listeners('mtg', expected)
                run.return_value = run.return_value.splitlines()[-1]
                with patch.object(core_updates.time, 'sleep'), self.assertRaisesRegex(RuntimeError, '9443'):
                    core_updates.verify_listeners('mtg', expected)
