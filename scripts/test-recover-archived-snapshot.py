"""Recovery invariants use tiny ZIPs and never start a database."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

SPEC = importlib.util.spec_from_file_location('recover', Path(__file__).with_name('recover-archived-snapshot.py'))
RECOVER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RECOVER)


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='skillbridge-recovery-test-')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / 'docs').mkdir()

    def archive(self, extra=None, bad_hash=False):
        receipt = {'status': 'passed', 'originalRestored': True, 'comparedPublicTables': 39,
            'releaseCopyRolePasswordCount': 0, 'releaseCopyHasUsers': False,
            'startedAtUtc': 'historical-start', 'finishedAtUtc': 'historical-end'}
        items = {RECOVER.PREFIX + 'source.js': b'export const ok = true;',
            RECOVER.PREFIX + 'docs/stabilization-docker-snapshot.json': json.dumps(receipt).encode(),
            RECOVER.DATABASE + 'PG_VERSION': b'18\n',
            RECOVER.DATABASE + 'global/pg_control': b'fixture-control'}
        items.update(extra or {})
        records = [{'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
                   for name, data in items.items()]
        if bad_hash:
            records[0]['sha256'] = '0' * 64
        manifest = json.dumps({'files': records}).encode()
        verification = {'delivery_policy': 'credential-free release', 'database_kind': 'docker',
            'snapshot': {'cluster_state': 'shut down', 'running_marker_absent': True},
            'entry_count': len(items) + 3, 'manifest_sha256': hashlib.sha256(manifest).hexdigest(),
            'required_project_files': ['source.js']}
        path = self.root / 'release.zip'
        with zipfile.ZipFile(path, 'w') as archive:
            for name, data in items.items():
                archive.writestr(name, data)
            archive.writestr('PACKAGE-MANIFEST.json', manifest)
            archive.writestr('PACKAGE-VERIFICATION.json', json.dumps(verification))
            archive.writestr('PACKAGE-README.txt', b'fixture')
        return path, RECOVER.sha_file(path)

    def test_exact_archive_hash_required_before_receipt_changes(self):
        path, _ = self.archive()
        (self.root / 'docs/stabilization-docker-snapshot.json').write_text('previous-receipt')
        with self.assertRaisesRegex(ValueError, 'SHA-256 mismatch'):
            RECOVER.recover_snapshot(path, '0' * 64, self.root)
        self.assertEqual((self.root / 'docs/stabilization-docker-snapshot.json').read_text(), 'previous-receipt')

    def test_payload_hash_mismatch_rejects_a_whole_file_hash_matched_zip(self):
        path, digest = self.archive(bad_hash=True)
        with self.assertRaisesRegex(ValueError, 'payload differs'):
            RECOVER.verify_archive(path, digest)

    def test_traversal_and_running_marker_are_rejected(self):
        for extra in [{RECOVER.DATABASE + '../escape': b'bad'},
                      {RECOVER.DATABASE + 'postmaster.pid': b'running'}]:
            path, digest = self.archive(extra)
            with self.assertRaises(ValueError):
                RECOVER.verify_archive(path, digest)

    def test_configured_secret_rejection_never_exposes_value(self):
        path, digest = self.archive({RECOVER.PREFIX + 'fixture.txt': b'private-secret-value'})
        with self.assertRaisesRegex(ValueError, '^Configured credential detected; recovery refused$'):
            RECOVER.verify_archive(path, digest, {b'private-secret-value'})

    def test_duplicate_entries_rejected(self):
        path, _ = self.archive()
        with zipfile.ZipFile(path, 'a') as archive:
            with self.assertWarns(UserWarning):
                archive.writestr(RECOVER.DATABASE + 'PG_VERSION', b'18')
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            RECOVER.verify_archive(path, RECOVER.sha_file(path))

    def test_recovery_is_explicitly_historical_and_archive_is_unchanged(self):
        path, digest = self.archive()
        receipt = RECOVER.recover_snapshot(path, digest, self.root)
        snapshot = Path(receipt['snapshot'])
        self.addCleanup(lambda: __import__('shutil').rmtree(snapshot.parent))
        self.assertFalse(receipt['freshSnapshotTaken'])
        self.assertFalse(receipt['liveDatabaseVerified'])
        self.assertEqual(receipt['historicalSnapshotReceipt']['finishedAtUtc'], 'historical-end')
        self.assertIn('comparedPublicTables', receipt['historicalValidationFields'])
        self.assertEqual(RECOVER.sha_file(path), digest)
        self.assertEqual((snapshot / 'global/pg_control').read_bytes(), b'fixture-control')
        self.assertEqual(len(list(snapshot.rglob('*'))), 3)
        self.assertFalse((snapshot / 'source.js').exists())

    def test_extraction_failure_preserves_the_existing_receipt_and_archive(self):
        path, digest = self.archive()
        receipt_path = self.root / 'docs/stabilization-docker-snapshot.json'
        receipt_path.write_text('previous-receipt')
        original_open = Path.open
        def reject_new_file(destination, mode='r', *args, **kwargs):
            if mode == 'xb':
                raise PermissionError('Fixture extraction refused')
            return original_open(destination, mode, *args, **kwargs)
        with patch.object(Path, 'open', reject_new_file):
            with self.assertRaisesRegex(PermissionError, 'Fixture extraction refused'):
                RECOVER.recover_snapshot(path, digest, self.root)
        self.assertEqual(receipt_path.read_text(), 'previous-receipt')
        self.assertEqual(RECOVER.sha_file(path), digest)


if __name__ == '__main__':
    unittest.main()
