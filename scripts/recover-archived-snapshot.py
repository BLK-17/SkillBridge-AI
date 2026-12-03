"""Recover a historical stopped Docker snapshot from an exact verified release.

This does not take a fresh/live database snapshot. It only permits retaining a
previously delivered clean baseline while releasing source-only repairs.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import stat
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PREFIX = 'skillbridge-ai/'
DATABASE = PREFIX + '.local-runtime/docker/postgres-data/'


def sha_file(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def configured_secrets(root):
    values = set()
    for filename in ('.env', '.env.docker'):
        path = root / filename
        if not path.is_file():
            continue
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            match = re.match(r'\s*(?:export\s+)?([A-Z_0-9]+)\s*=\s*(.*?)\s*$', line)
            if match and re.search(r'(?:API_KEY|PASSWORD|SECRET|TOKEN|DATABASE_URL)$', match[1]):
                value = match[2].strip('"\'')
                if len(value) >= 8 and not value.startswith(('replace_', 'your_')):
                    values.add(value.encode())
    return values


def safe_member(info):
    name = info.filename
    parts = PurePosixPath(name).parts
    if (not name or '\\' in name or ':' in name or name.startswith('/')
            or '..' in parts or '.' in name.split('/') or '\x00' in name
            or stat.S_ISLNK(info.external_attr >> 16)):
        raise ValueError('Unsafe or unsupported archive member; recovery refused')


def verify_archive(archive_path, expected_sha, secrets=()):
    """Read every member to enforce CRC, payload hashes and configured secrets."""
    if not re.fullmatch(r'[a-fA-F0-9]{64}', expected_sha):
        raise ValueError('An exact expected SHA-256 is required')
    archive_sha = sha_file(archive_path)
    if archive_sha != expected_sha.lower():
        raise ValueError('Release SHA-256 mismatch; recovery refused')
    if archive_path.stat().st_size >= 512_000_000:
        raise ValueError('Release exceeds the strict size limit')
    overlap = max((len(value) for value in secrets), default=1) - 1
    with zipfile.ZipFile(archive_path) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise ValueError('Duplicate archive entries')
        for info in archive.infolist():
            safe_member(info)
        manifest_raw = archive.read('PACKAGE-MANIFEST.json')
        manifest = json.loads(manifest_raw)
        verification = json.loads(archive.read('PACKAGE-VERIFICATION.json'))
        if (verification.get('delivery_policy') != 'credential-free release'
                or verification.get('database_kind') != 'docker'
                or verification.get('snapshot', {}).get('cluster_state') != 'shut down'
                or verification.get('snapshot', {}).get('running_marker_absent') is not True
                or verification.get('entry_count') != len(names)
                or verification.get('manifest_sha256') != hashlib.sha256(manifest_raw).hexdigest()):
            raise ValueError('Incomplete or incompatible archive verification metadata')
        rows = manifest['files']
        records = {row['path']: row for row in rows}
        metadata = {'PACKAGE-MANIFEST.json', 'PACKAGE-README.txt', 'PACKAGE-VERIFICATION.json'}
        if (len(records) != len(rows)
                or set(name for name in names if not name.endswith('/')) != set(records) | metadata):
            raise ValueError('Manifest or exact member set is inconsistent')
        for required in verification.get('required_project_files', []):
            if PREFIX + required not in records:
                raise ValueError('Required release source is missing')
        for index, info in enumerate(archive.infolist(), 1):
            digest = hashlib.sha256()
            size, tail = 0, b''
            with archive.open(info) as source:
                for chunk in iter(lambda: source.read(1024 * 1024), b''):
                    combined = tail + chunk
                    if any(value in combined for value in secrets):
                        raise ValueError('Configured credential detected; recovery refused')
                    tail = combined[-overlap:] if overlap else b''
                    digest.update(chunk)
                    size += len(chunk)
            if info.filename in records:
                row = records[info.filename]
                if row['bytes'] != size or row['sha256'] != digest.hexdigest():
                    raise ValueError('Archived payload differs from manifest')
            if index % 10000 == 0:
                print(f'Verified historical release {index}/{len(names)} members', flush=True)
        receipt = json.loads(archive.read(PREFIX + 'docs/stabilization-docker-snapshot.json'))
        if (receipt.get('status') != 'passed' or receipt.get('originalRestored') is not True
                or receipt.get('comparedPublicTables') != 39
                or receipt.get('releaseCopyRolePasswordCount') != 0
                or receipt.get('releaseCopyHasUsers') is not False
                or archive.read(DATABASE + 'PG_VERSION').strip() != b'18'
                or DATABASE + 'global/pg_control' not in records
                or DATABASE + 'postmaster.pid' in names):
            raise ValueError('Historical stopped database snapshot receipt is incomplete')
        database_names = sorted(name for name in records if name.startswith(DATABASE))
        if not database_names:
            raise ValueError('Database snapshot is missing')
        return receipt, database_names, {
            'archiveSha256': archive_sha, 'archiveBytes': archive_path.stat().st_size,
            'members': len(names), 'crc': 'passed every member',
            'payloadHashVerification': 'passed', 'configuredCredentialScan': 'passed',
            'requiredFiles': 'passed', 'uniqueAndSafeEntries': 'passed',
            'databasePayloadFiles': len(database_names)
        }


def recover_snapshot(archive_path, expected_sha, root=ROOT):
    # Validation completes before extraction or replacing the workspace receipt.
    original, names, verified = verify_archive(archive_path, expected_sha, configured_secrets(root))
    temporary = Path(tempfile.mkdtemp(prefix='skillbridge-retained-release-'))
    snapshot = temporary / 'postgres-data'
    snapshot.mkdir()
    with zipfile.ZipFile(archive_path) as archive:
        for name in names:
            relative = PurePosixPath(name[len(DATABASE):])
            destination = snapshot.joinpath(*relative.parts)
            if not destination.resolve().is_relative_to(snapshot.resolve()):
                raise ValueError('Snapshot extraction escaped its new temporary directory')
            destination.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(name) as source, destination.open('xb') as target:
                for chunk in iter(lambda: source.read(1024 * 1024), b''):
                    target.write(chunk)
    receipt = {**original, 'snapshot': str(snapshot),
        'source': 'Retained historical clean Docker release baseline; no live database opened',
        'freshSnapshotTaken': False, 'liveDatabaseVerified': False,
        'currentDatabaseDataModified': False,
        'recoveredAtUtc': datetime.now(timezone.utc).isoformat(),
        'reusedFromArchiveSha256': verified['archiveSha256'],
        'sourceArchive': str(archive_path.resolve()),
        'archiveVerification': verified,
        'historicalSnapshotReceipt': original,
        'historicalValidationFields': ['originalRestored', 'comparedPublicTables',
            'cleanSourceCopyAtUtc', 'clusterState', 'releaseCopyHasUsers',
            'releaseCopyRolePasswordCount', 'startedAtUtc', 'finishedAtUtc'],
        'scope': 'Byte-identical retained database baseline for a source repair release. '
            'Historical table comparison and original-state restoration are not new live checks.'}
    receipt_path = root / 'docs/stabilization-docker-snapshot.json'
    pending = receipt_path.with_suffix('.json.pending')
    pending.write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    pending.replace(receipt_path)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, default=ROOT.parent / 'SkillBridge-AI-Complete.zip')
    parser.add_argument('--expected-sha256', required=True)
    args = parser.parse_args()
    receipt = recover_snapshot(args.archive.resolve(), args.expected_sha256)
    print(json.dumps({key: receipt[key] for key in ['snapshot', 'freshSnapshotTaken',
        'liveDatabaseVerified', 'reusedFromArchiveSha256', 'archiveVerification', 'scope']}, indent=2))


if __name__ == '__main__':
    main()
