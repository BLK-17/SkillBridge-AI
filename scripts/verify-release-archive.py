"""Independently verify the credential-free Docker delivery without importing its packager."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]

def sha_file(path):
    result = hashlib.sha256()
    with path.open('rb') as source:
        while chunk := source.read(1024 * 1024):
            result.update(chunk)
    return result.hexdigest()

def source_sha(path, archive_sha):
    # The workspace report may append the sealed archive receipt afterwards.
    # Its immutable pre-seal content remains byte-for-byte inside the ZIP.
    if path in {ROOT / 'docs/final-pending-work-report.md', ROOT / 'docs/final-pending-work-completion.md'}:
        content = path.read_bytes()
        marker = b'\n<!-- POST-SEAL DELIVERY RECEIPT -->\n'
        if marker in content:
            original, footer = content.split(marker, 1)
            match = re.search(rb'```json\s*(\{.*?\})\s*```', footer, re.S)
            assert match, 'Invalid post-seal receipt'
            receipt = json.loads(match[1])
            assert receipt['sha256'] == archive_sha and receipt['independentVerification'] == 'passed'
            return hashlib.sha256(original).hexdigest()
    return sha_file(path)

def excluded(name):
    parts = Path(name).parts
    base = parts[-1] if parts else ''
    return (any(part in {'.git', '.claude', '.cache', '.vite', '.vite-temp', '__pycache__', '.pytest_cache', '.ruff_cache', '.mypy_cache', 'coverage'} for part in parts)
        or base == '.env' or base.startswith('.env.') and base != '.env.example'
        or base in {'.npmrc', '.pypirc', 'credentials.json'}
        or base.endswith(('.pyc', '.pyo', '.log', '.partial', '.pending', '.zip', '.pid'))
        or name in {'apps/web/dist', 'apps/api/dist'}
        or name.startswith('.local-runtime/') and len(parts) > 1
        and parts[1].startswith('postgres-') and parts[1] != 'postgres-tools')

def files(directory, relative=Path(), ancestors=frozenset()):
    real = directory.resolve()
    if real in ancestors:
        raise RuntimeError('Directory cycle during independent inventory')
    for item in directory.iterdir():
        name = relative / item.name
        if excluded(name.as_posix()):
            continue
        if item.is_dir():
            yield from files(item, name, ancestors | {real})
        elif item.is_file():
            yield name.as_posix(), item

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, default=ROOT.parent / 'SkillBridge-AI-Complete.zip')
    parser.add_argument('--snapshot', type=Path, required=True)
    args = parser.parse_args()
    size = args.archive.stat().st_size
    archive_sha = sha_file(args.archive)
    assert size < 512_000_000, 'Archive exceeds strict byte limit'
    prefix = 'skillbridge-ai/'
    database_prefix = '.local-runtime/docker/postgres-data/'
    expected = {prefix + name: file for name, file in files(ROOT) if not name.startswith(database_prefix)}
    snapshot_files = {prefix + database_prefix + item.relative_to(args.snapshot).as_posix(): item
                      for item in args.snapshot.rglob('*') if item.is_file()}
    expected.update(snapshot_files)
    secrets = set()
    for filename in ('.env', '.env.docker'):
        env_file = ROOT / filename
        if not env_file.is_file():
            continue
        for line in env_file.read_text(encoding='utf-8-sig').splitlines():
            match = re.match(r'\s*(?:export\s+)?([A-Z_0-9]+)\s*=\s*(.*?)\s*$', line)
            if match and re.search(r'(?:API_KEY|PASSWORD|SECRET|TOKEN|DATABASE_URL)$', match[1]):
                value = match[2].strip('"\'')
                if len(value) >= 8 and not value.startswith(('replace_', 'your_')):
                    secrets.add(value.encode())
    overlap = max(map(len, secrets), default=1) - 1
    with zipfile.ZipFile(args.archive) as archive:
        names = archive.namelist()
        assert len(names) == len(set(names)), 'Duplicate members'
        assert all('..' not in Path(name).parts and not name.startswith('/') for name in names), 'Unsafe path'
        manifest_raw = archive.read('PACKAGE-MANIFEST.json')
        manifest = json.loads(manifest_raw)
        verification = json.loads(archive.read('PACKAGE-VERIFICATION.json'))
        assert verification['manifest_sha256'] == hashlib.sha256(manifest_raw).hexdigest()
        assert verification['entry_count'] == len(names)
        assert verification['delivery_policy'] == 'credential-free release'
        assert verification['database_kind'] == 'docker'
        assert verification['snapshot']['cluster_state'] == 'shut down'
        assert verification['snapshot']['running_marker_absent'] is True
        records = {row['path']: row for row in manifest['files']}
        assert len(records) == len(manifest['files']), 'Duplicate manifest records'
        assert set(records) == set(expected), 'Archive payload differs from independent source/snapshot inventory'
        assert {name for name in names if not name.endswith('/')} == set(records) | {
            'PACKAGE-MANIFEST.json', 'PACKAGE-README.txt', 'PACKAGE-VERIFICATION.json'}
        for index, info in enumerate(archive.infolist(), 1):
            digest = hashlib.sha256()
            count = 0
            tail = b''
            with archive.open(info) as stream:
                while chunk := stream.read(1024 * 1024):
                    combined = tail + chunk
                    assert not any(secret in combined for secret in secrets), f'Configured credential in archive: {info.filename}'
                    tail = combined[-overlap:] if overlap else b''
                    digest.update(chunk); count += len(chunk)
            if info.filename in records:
                row = records[info.filename]
                assert count == row['bytes'] and digest.hexdigest() == row['sha256'], f'Payload mismatch: {info.filename}'
                assert source_sha(expected[info.filename], archive_sha) == row['sha256'], f'Source mismatch: {info.filename}'
            if index % 10000 == 0:
                print(f'Independently verified {index}/{len(names)} members', flush=True)
        for name in verification['required_project_files']:
            assert prefix + name in records, f'Missing required source: {name}'
        assert not any(excluded(name.removeprefix(prefix)) for name in names if name.startswith(prefix) and not name.startswith(prefix + database_prefix))
        snapshot_receipt = json.loads(archive.read(prefix + 'docs/stabilization-docker-snapshot.json'))
        assert snapshot_receipt['status'] == 'passed' and snapshot_receipt['originalRestored']
        assert snapshot_receipt['comparedPublicTables'] == 39
        assert snapshot_receipt['releaseCopyRolePasswordCount'] == 0
        assert snapshot_receipt['releaseCopyHasUsers'] is False
        assert archive.read(prefix + database_prefix + 'PG_VERSION').strip() == b'18'
        assert prefix + database_prefix + 'postmaster.pid' not in names
        backup = json.loads(archive.read(prefix + 'docs/docker-release-data-backup.json'))
        assert backup['transactionalRestoreVerified'] and backup['restoredAndComparedTables'] == 39
        assert records[prefix + backup['backup']]['sha256'] == backup['sha256']
        inventory = json.loads(archive.read(prefix + 'docs/stabilization-source-inventory.json'))
        assert inventory['count'] == len(inventory['files'])
        for source in inventory['files']:
            assert records[prefix + source['path']]['sha256'] == source['sha256'], f'Source inventory differs: {source["path"]}'
        regression = archive.read(prefix + 'docs/stabilization-final-regression.txt').decode()
        validation = json.loads(archive.read(prefix + 'docs/stabilization-validation-summary.json'))
        counts = validation['tests']
        assert counts['api'] >= 173 and counts['web'] >= 147, 'Current regression coverage is missing'
        assert re.findall(r'^# tests (\d+)$', regression, re.M) == [str(counts['api']), str(counts['web'])]
        assert re.findall(r'^# fail (\d+)$', regression, re.M) == ['0', '0']
        assert re.findall(r'^# skipped (\d+)$', regression, re.M) == ['0', '0']
        commands = json.loads(archive.read(prefix + 'docs/stabilization-final-command-results.json'))
        assert {step['name'] for step in commands} == {'regression', 'lint', 'typecheck-contracts', 'build', 'production-audit', 'full-audit', 'dependencies'}
        assert all(step['exit'] == 0 for step in commands), 'A release quality gate failed'
        fixture = json.loads(archive.read(prefix + 'docs/stabilization-database-receipt.json'))
        assert fixture['created'] and fixture['dropped'] and fixture['offline'] and fixture['exit'] == 0
        assert fixture['originalDatabaseModified'] is False
        interview = json.loads(archive.read(prefix + 'docs/stabilization-live-interview.json'))
        assert interview['status'] == 'passed' and interview['answersSaved'] == 5
        assert interview['savedReportReloadMatches'] and interview['repeatedAnswersAvoidedProviderCalls']
        disposable = json.loads(archive.read(prefix + 'docs/current-disposable-verification.json'))
        assert disposable['status'] == 'passed' and disposable['clusterStopped']
        assert disposable['originalNativeDataOpened'] is False and disposable['remainingFixtureDatabases'] == 0
        states = json.loads(archive.read(prefix + 'docs/stabilization-docker-state.json'))
        for state in states:
            if state['service'] == 'migrate':
                assert state['state'] == 'exited' and state['exitCode'] == 0
            else:
                assert state['health'] == 'healthy' and state['state'] == 'running'
                assert all(port['URL'] == '127.0.0.1' for port in state.get('publishers') or [])
    print(json.dumps({'archive': str(args.archive.resolve()), 'bytes': size,
        'sha256': archive_sha, 'crc': 'passed every member',
        'payloadHashVerification': 'passed', 'sourceAndSnapshotExactSet': 'passed',
        'members': len(names), 'payloadFiles': len(records), 'snapshotFiles': len(snapshot_files),
        'configuredCredentialScan': 'passed',
        'independentVerification': 'passed',
        'databaseSnapshotFresh': snapshot_receipt.get('freshSnapshotTaken', True),
        'databaseSnapshotReusedFromArchive': snapshot_receipt.get('reusedFromArchiveSha256'),
        'verifiedAtUtc': datetime.now(timezone.utc).isoformat()}, indent=2))

if __name__ == '__main__':
    main()
