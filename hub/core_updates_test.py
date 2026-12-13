import io
import pathlib
import struct
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import core_updates

class CoreUpdateTests(unittest.TestCase):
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
