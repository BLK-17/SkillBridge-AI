"""Small corruption/atomic-publication tests; no project database is modified."""
import hashlib
import importlib.util
import io
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

SPEC = importlib.util.spec_from_file_location('full_packager', Path(__file__).with_name('package-full-project.py'))
PACK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PACK)


class PackagingTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='skillbridge-package-test-')
        self.root = Path(self.temporary.name)
        self.addCleanup(self.temporary.cleanup)

    def make_archive(self, items=None):
        items = items or {'skillbridge-ai/source.txt': b'current source', 'PACKAGE-MANIFEST.json': b'{}',
                          'PACKAGE-README.txt': b'private', 'PACKAGE-VERIFICATION.json': b'{}'}
        archive = self.root / 'pending.zip'
        with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_STORED) as target:
            for name, data in items.items():
                target.writestr(name, data)
        records = [{'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()} for name, data in items.items()]
        return archive, records, list(items)

    def test_streaming_boundaries_and_content(self):
        for size in [0, 1, 65535, 65536, 65537, 300001]:
            data = bytes(i % 251 for i in range(size))
            result = bytearray()
            for chunk in PACK.stream_chunks(io.BytesIO(data)):
                self.assertLessEqual(len(chunk), 65536)
                result.extend(chunk)
            self.assertEqual(result, data)

    def test_safe_release_excludes_credentials_history_and_caches_but_keeps_dependencies(self):
        for name in ['.env', '.env.docker', 'apps/api/.env.production', '.git/objects/ab/file',
                     '.local-runtime/postgres-data', '.local-runtime/postgres-recovered-data/base',
                     'services/ai/venv/Lib/__pycache__', 'apps/web/dist', '.local-runtime/api.stdout.log']:
            self.assertTrue(PACK.release_excluded(name), name)
        for name in ['.env.example', '.gitignore', '.dockerignore',
                     'node_modules/example/dist/index.js', 'services/ai/venv/Lib/site-packages/example.py',
                     '.local-runtime/postgres-tools/pg_controldata.exe', 'docs/final-pending-work-report.md']:
            self.assertFalse(PACK.release_excluded(name), name)

    def test_secret_scan_rejects_split_chunk_without_exposing_value(self):
        credential = b'private-fixture-value'
        with self.assertRaisesRegex(RuntimeError, '^Configured credential detected; publication refused$'):
            list(PACK.scan_secrets([b'safe private-fixt', b'ure-value end'], [credential]))
        data = b'clean release bytes'
        self.assertEqual(b''.join(PACK.scan_secrets([data], [credential])), data)

    def test_filtered_inventory_never_traverses_excluded_private_directory(self):
        (self.root / '.git').mkdir()
        (self.root / '.git/private').write_text('must not ship')
        (self.root / '.env').write_text('KEY=not-for-delivery')
        (self.root / '.env.example').write_text('KEY=')
        (self.root / 'source.js').write_text('export const ok=true')
        entries = PACK.inventory(self.root, PACK.release_excluded)
        self.assertEqual({name for name, _, _ in entries}, {'.env.example', 'source.js'})

    def test_exact_member_set_and_hash_are_enforced(self):
        archive, records, names = self.make_archive()
        PACK.verify_archive(archive, records, names)
        with self.assertRaises(RuntimeError):
            PACK.verify_archive(archive, records, names + ['missing.txt'])
        records[0]['sha256'] = '0' * 64
        with self.assertRaises(RuntimeError):
            PACK.verify_archive(archive, records, names)

    def test_duplicate_members_are_rejected(self):
        archive, records, names = self.make_archive()
        with zipfile.ZipFile(archive, 'a') as target:
            with self.assertWarns(UserWarning):
                target.writestr(names[0], b'duplicate')
        with self.assertRaisesRegex(RuntimeError, 'Duplicate'):
            PACK.verify_archive(archive, records, names)

    def test_truncated_archive_is_rejected_before_replacing_previous_delivery(self):
        archive, records, names = self.make_archive()
        archive.write_bytes(archive.read_bytes()[:-8])
        delivery = self.root / 'complete.zip'; delivery.write_bytes(b'previous complete delivery')
        with self.assertRaises(zipfile.BadZipFile):
            PACK.publish_archive(archive, delivery, records, names)
        self.assertEqual(delivery.read_bytes(), b'previous complete delivery')

    def test_missing_bootstrap_source_is_rejected(self):
        for name in PACK.REQUIRED_PROJECT_FILES:
            target = self.root / name; target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('fixture')
        PACK.validate_project(self.root)
        (self.root / 'apps/api/src/server.js').unlink()
        with self.assertRaisesRegex(RuntimeError, 'apps/api/src/server.js'):
            PACK.validate_project(self.root)

    def test_crc_corruption_in_metadata_is_detected(self):
        archive, records, names = self.make_archive()
        with zipfile.ZipFile(archive) as target:
            item = target.getinfo('PACKAGE-README.txt')
            offset = item.header_offset + 30 + len(item.filename.encode()) + len(item.extra)
        with archive.open('r+b') as target:
            target.seek(offset); target.write(b'X')
        with self.assertRaises(zipfile.BadZipFile):
            PACK.verify_archive(archive, records, names)

    def test_size_limit_is_strict(self):
        PACK.validate_delivery_size(511_999_999)
        for size in [512_000_000, 512_000_001]:
            with self.assertRaises(RuntimeError):
                PACK.validate_delivery_size(size)

    def test_failed_verification_preserves_previous_delivery(self):
        archive, records, names = self.make_archive()
        delivery = self.root / 'complete.zip'; delivery.write_bytes(b'previous valid delivery')
        records[0]['sha256'] = '0' * 64
        with self.assertRaises(RuntimeError):
            PACK.publish_archive(archive, delivery, records, names)
        self.assertEqual(delivery.read_bytes(), b'previous valid delivery')

    def test_failed_independent_verification_preserves_previous_delivery(self):
        archive, records, names = self.make_archive()
        delivery = self.root / 'complete.zip'; delivery.write_bytes(b'previous valid delivery')
        def reject_candidate(candidate):
            self.assertTrue(candidate.exists())
            self.assertEqual(delivery.read_bytes(), b'previous valid delivery')
            raise RuntimeError('Independent verification failed')
        with self.assertRaisesRegex(RuntimeError, 'Independent verification failed'):
            PACK.publish_archive(archive, delivery, records, names, reject_candidate)
        self.assertEqual(delivery.read_bytes(), b'previous valid delivery')
        self.assertTrue(archive.exists())

    def test_successful_publication_has_independent_receipt(self):
        archive, records, names = self.make_archive()
        delivery = self.root / 'complete.zip'
        receipt = PACK.publish_archive(archive, delivery, records, names)
        self.assertEqual(receipt['entry_count'], 4)
        self.assertEqual(receipt['verified_files'], 1)
        self.assertEqual(receipt['sha256'], hashlib.sha256(delivery.read_bytes()).hexdigest())
        self.assertIn('timestamp_utc', receipt)
        self.assertFalse(archive.exists())

    def test_snapshot_requires_clean_shutdown_matching_version_and_no_pid(self):
        snapshot = self.root / 'database'; (snapshot / 'global').mkdir(parents=True)
        (snapshot / 'PG_VERSION').write_text('18\n')
        (snapshot / 'global/pg_control').write_bytes(b'fixture')
        result = subprocess.CompletedProcess([], 0, stdout='Database cluster state:               shut down\n')
        with patch.object(PACK.subprocess, 'run', return_value=result):
            self.assertEqual(PACK.validate_snapshot(snapshot, '18', 'fixture-tool')['cluster_state'], 'shut down')
            result.stderr = 'WARNING: calculated CRC checksum does not match value stored in file'
            with self.assertRaises(RuntimeError):
                PACK.validate_snapshot(snapshot, '18', 'fixture-tool')
            result.stderr = None
            result.stdout = 'Database cluster state:               in production\n'
            with self.assertRaises(RuntimeError):
                PACK.validate_snapshot(snapshot, '18', 'fixture-tool')
            result.stdout = 'Database cluster state:               shut down\n'
            with self.assertRaises(RuntimeError):
                PACK.validate_snapshot(snapshot, '17', 'fixture-tool')
            (snapshot / 'postmaster.pid').write_text('fixture pid')
            with self.assertRaises(RuntimeError):
                PACK.validate_snapshot(snapshot, '18', 'fixture-tool')


if __name__ == '__main__':
    unittest.main()
