"""Create and verify a complete ZIP, including ignored and hidden project files."""

import argparse
import atexit
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
import zipfile
from datetime import datetime, timezone
from uuid import uuid4

REQUIRED_PROJECT_FILES = (
    'package.json', 'package-lock.json', '.env.example', 'docker-compose.yml',
    'apps/api/src/server.js', 'apps/web/src/App.jsx',
    'apps/api/src/sql/017_college_enrollment.sql',
    'apps/api/src/sql/018_college_verification_events.sql',
    'apps/api/src/sql/019_interview_voice_evaluation.sql',
    'apps/api/src/services/interviewEvaluation.js',
    'apps/web/src/lib/interviewVoice.js',
    'apps/web/src/components/student/InterviewEvaluation.jsx',
    'apps/web/src/components/EnrollmentCenter.jsx',
    'apps/web/src/lib/enrollmentForm.js',
    'docs/enrollment-input-report.md',
    'docs/final-pending-work-report.md',
    'docs/final-pending-work-plan.md',
    'docs/runtime-and-database-readiness.md',
    'docs/final-pending-work-completion.md',
    'scripts/verify-provider-availability.mjs',
    'scripts/verify-release-archive.py',
    'scripts/verify-live-interview.mjs',
    'services/ai/requirements-local-lock.txt',
    'apps/web/src/lib/interviewSession.js',
    'apps/web/src/tests/interview-session.test.js',
    'apps/web/src/lib/interviewStorage.js',
    'apps/web/src/tests/interview-storage.test.js',
    'shared/interviewContract.mjs',
    'apps/api/src/services/interviewFinalizationService.js',
    'tsconfig.contracts.json',
    'apps/web/src/lib/interviewRequests.js',
    'apps/web/src/lib/interviewProgress.js',
    'apps/web/src/hooks/useInterviewRequests.js',
    'apps/web/src/hooks/useInterviewProgress.js',
    'apps/web/src/components/student/InterviewImpact.jsx',
    'apps/web/src/components/student/InterviewTranscript.jsx',
    'apps/web/src/components/student/InterviewReportActions.jsx',
    'apps/web/src/components/student/InterviewPracticePlan.jsx',
    'apps/web/src/lib/interviewReport.js',
    'apps/web/src/lib/interviewPractice.js',
    'apps/web/src/lib/outputClarity.js',
    'apps/api/src/services/interviewLiveState.js',
    'apps/api/src/tests/interviewLiveState.test.js',
    'apps/web/src/lib/interviewFlow.js',
    'apps/web/src/lib/interviewLive.js',
    'apps/web/src/hooks/useInterviewLive.js',
    'apps/web/src/components/student/InterviewLiveStatus.jsx',
    'apps/web/src/tests/interview-flow.test.js',
    'apps/web/src/tests/interview-live.test.js',
    'apps/web/src/tests/interview-live-render.test.js',
    'apps/web/src/tests/interview-playback-completion.test.js',
    'apps/web/src/tests/interview-simulation.test.js',
    'apps/web/src/tests/interview-report.test.js',
    'apps/web/src/tests/interview-output-components.test.js',
    'apps/web/src/tests/interview-practice.test.js',
    'apps/web/src/tests/interview-practice-render.test.js',
    'apps/web/src/tests/output-clarity.test.js',
    'apps/web/src/tests/interview-progress.test.js',
    'apps/web/src/tests/interview-requests.test.js',
    'apps/web/src/tests/interview-impact.test.js',
    'apps/api/src/tests/interviewContract.test.js',
    'scripts/verification-tools.mjs',
    'scripts/verification-tools.test.mjs',
    '.github/workflows/ci.yml',
    'scripts/verify-disposable-local.mjs',
    'docs/current-disposable-verification.json',
    'docs/stabilization-database-receipt.json',
    'scripts/recover-archived-snapshot.py',
    'scripts/test-recover-archived-snapshot.py',
    'apps/api/Dockerfile', 'apps/web/Dockerfile',
    'apps/web/nginx.conf', 'services/ai/Dockerfile',
    'Start-Docker.cmd', 'scripts/start-docker.mjs', 'scripts/backup-docker-data.mjs',
    'docs/docker-release-report.md',
    'scripts/prepare-docker-release-snapshot.mjs',
    'scripts/stabilization-checks.mjs', 'scripts/stabilization-python-checks.py',
    'docs/readiness-final-remediation-report.md',
)


def validate_project(root):
    missing = [name for name in REQUIRED_PROJECT_FILES if not (Path(root) / name).is_file()]
    if missing:
        raise RuntimeError('Required project files missing: ' + ', '.join(missing))


def stream_chunks(source):
    """Reuse a small buffer, including on memory-constrained Windows desktops."""
    buffer = bytearray(64 * 1024)
    view = memoryview(buffer)
    while count := source.readinto(buffer):
        yield view[:count]


def release_excluded(name):
    """Delivery policy for a credential-free release; never deletes workspace data."""
    parts = Path(name).parts
    base = parts[-1] if parts else ''
    if any(part in {'.git', '.claude', '.cache', '.vite', '.vite-temp', '__pycache__', '.pytest_cache', '.ruff_cache', '.mypy_cache', 'coverage'} for part in parts):
        return True
    if base == '.env' or (base.startswith('.env.') and base != '.env.example'):
        return True
    if base in {'.npmrc', '.pypirc', 'credentials.json'} or base.endswith(('.pyc', '.pyo', '.log', '.partial', '.pending', '.zip', '.pid')):
        return True
    if name in {'apps/web/dist', 'apps/api/dist'}:
        return True
    if name.startswith('.local-runtime/'):
        runtime = parts[1] if len(parts) > 1 else ''
        if runtime.startswith('postgres-') and runtime not in {'postgres-tools'}:
            return True
        if base.endswith(('.stdout.log', '.stderr.log')):
            return True
    return False


def configured_secrets(root):
    """Read configured secrets for comparison only; never store values in receipts."""
    values = set()
    for filename in ('.env', '.env.docker'):
        source = Path(root) / filename
        if not source.is_file():
            continue
        for line in source.read_text(encoding='utf-8-sig').splitlines():
            match = re.match(r'\s*(?:export\s+)?([A-Z_0-9]+)\s*=\s*(.*?)\s*$', line)
            if not match or not re.search(r'(?:API_KEY|PASSWORD|SECRET|TOKEN|DATABASE_URL)$', match[1]):
                continue
            value = match[2].strip('"\'')
            if len(value) >= 8 and not value.startswith(('replace_', 'your_')):
                values.add(value.encode('utf-8'))
    return sorted(values, key=len, reverse=True)


def scan_secrets(chunks, secrets):
    overlap = max((len(value) for value in secrets), default=1) - 1
    tail = b''
    for chunk in chunks:
        data = tail + bytes(chunk)
        if any(value in data for value in secrets):
            raise RuntimeError('Configured credential detected; publication refused')
        tail = data[-overlap:] if overlap else b''
        yield chunk


def inventory(root, exclude=None):
    """Expand workspace junctions while rejecting directory cycles."""
    entries = []

    def visit(directory, relative, ancestors):
        real = directory.resolve()
        if real in ancestors:
            raise RuntimeError(f"Directory link cycle: {directory}")
        ancestors = ancestors | {real}
        children = sorted(directory.iterdir(), key=lambda item: item.name.lower())
        if not children:
            entries.append((relative.as_posix() + "/", directory, None))
        for child in children:
            name = relative / child.name
            if exclude and exclude(name.as_posix()):
                continue
            if child.is_dir():
                visit(child, name, ancestors)
            elif child.is_file():
                stat = child.stat()
                entries.append((name.as_posix(), child, (stat.st_size, stat.st_mtime_ns)))
            else:
                raise RuntimeError(f"Unreadable or unsupported entry: {child}")

    visit(root, Path(), set())
    return entries


def validate_snapshot(snapshot, expected_version, control_tool):
    snapshot = Path(snapshot)
    if not (snapshot / 'PG_VERSION').is_file() or not (snapshot / 'global/pg_control').is_file():
        raise RuntimeError('The offline PostgreSQL snapshot is incomplete')
    if (snapshot / 'postmaster.pid').exists():
        raise RuntimeError('Snapshot has a running-server marker; take a new stopped copy')
    version = (snapshot / 'PG_VERSION').read_text().strip()
    if version != expected_version:
        raise RuntimeError('Snapshot PostgreSQL major version does not match this project')
    # Embedded distributions may ship only postgres/pg_ctl/initdb. An official
    # standalone control utility can share the existing runtime DLL directory.
    runtime_bin = Path(__file__).resolve().parents[1] / '.local-runtime/node_modules/@embedded-postgres/windows-x64/native/bin'
    result = subprocess.run([str(control_tool), str(snapshot)], capture_output=True,
                            text=True, check=True, env={**os.environ, 'LC_ALL': 'C',
                            'PATH': str(runtime_bin) + os.pathsep + os.environ.get('PATH', '')}, timeout=30)
    if (result.stderr or '').strip():
        raise RuntimeError('PostgreSQL control utility reported warnings; snapshot rejected')
    state = next((line.split(':', 1)[1].strip() for line in result.stdout.splitlines()
                  if line.startswith('Database cluster state:')), None)
    if state != 'shut down':
        raise RuntimeError('PostgreSQL control data does not confirm a clean offline snapshot')
    return {'major_version': version, 'cluster_state': state, 'running_marker_absent': True}


def verify_archive(path, records, expected_names):
    """Exhaust every member in bounded chunks: ZipExtFile enforces each CRC."""
    with zipfile.ZipFile(path, 'r') as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise RuntimeError('Duplicate archive paths')
        if set(names) != set(expected_names):
            raise RuntimeError('Missing or unexpected archive entries')
        expected = {item['path']: item for item in records}
        if len(expected) != len(records) or not set(expected).issubset(names):
            raise RuntimeError('Manifest records do not match archive members')
        for index, name in enumerate(names, 1):
            digest = hashlib.sha256()
            size = 0
            with archive.open(name) as source:
                for chunk in stream_chunks(source):
                    digest.update(chunk)
                    size += len(chunk)
            item = expected.get(name)
            if item and (size != item['bytes'] or digest.hexdigest() != item['sha256']):
                raise RuntimeError(f'Archive hash verification failed: {name}')
            if not item and (not name.endswith('/') or size):
                raise RuntimeError(f'Archive member is not covered by verification: {name}')
            if index % 10000 == 0:
                print(f'Verified {index:,}/{len(names):,} entries', flush=True)


def validate_delivery_size(size):
    if size >= 512_000_000:
        raise RuntimeError(f'ZIP exceeds the requested 512 MB limit: {size:,} bytes')


def publish_archive(pending, output, records, expected_names, validate_candidate=None):
    verify_archive(pending, records, expected_names)
    size = pending.stat().st_size
    validate_delivery_size(size)
    digest = hashlib.sha256()
    with pending.open('rb') as source:
        for chunk in stream_chunks(source):
            digest.update(chunk)
    receipt = {'archive': str(output), 'bytes': size, 'MB': round(size / 1_000_000, 2),
               'MiB': round(size / 1024**2, 2),
               'verified_files': sum(item['path'].startswith('skillbridge-ai/') for item in records),
               'entry_count': len(expected_names), 'sha256': digest.hexdigest(),
               'crc_verification': 'passed: every member fully read',
               'manifest_verification': 'passed: every file hash and exact member set',
               'timestamp_utc': datetime.now(timezone.utc).isoformat()}
    if validate_candidate:
        validate_candidate(pending)
        receipt['independent_verification'] = 'passed before atomic replacement'
    # Never replace the previous complete archive before all checks pass.
    os.replace(pending, output)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    root = Path(__file__).resolve().parents[1]
    parser.add_argument("--output", type=Path, default=root.parent / "SkillBridge-AI-Complete.zip")
    parser.add_argument("--db-snapshot", required=True, type=Path,
                        help="A copy taken while the embedded database was stopped")
    parser.add_argument('--safe-release', action='store_true',
                        help='Exclude private configuration, Git history, logs and caches; reject configured credentials')
    parser.add_argument('--database-kind', choices=('native', 'docker'), default='native')
    args = parser.parse_args()
    output = args.output.resolve()
    if output.is_relative_to(root):
        raise RuntimeError("Place the ZIP outside the project to prevent self-inclusion")
    pending = output.with_name(f".{output.name}.{uuid4().hex}.partial")
    atexit.register(lambda: pending.unlink(missing_ok=True))
    validate_project(root)
    control_tool = root / '.local-runtime/node_modules/@embedded-postgres/windows-x64/native/bin/pg_controldata.exe'
    if not control_tool.is_file():
        control_tool = root / '.local-runtime/postgres-tools/pg_controldata.exe'
    if not control_tool.is_file():
        raise RuntimeError('Install the matching official pg_controldata utility in .local-runtime/postgres-tools before packaging')
    runtime_bin = root / '.local-runtime/node_modules/@embedded-postgres/windows-x64/native/bin'
    control_version = subprocess.run([str(control_tool), '--version'], capture_output=True,
        text=True, check=True, timeout=30, env={**os.environ,
        'PATH': str(runtime_bin) + os.pathsep + os.environ.get('PATH', '')}).stdout.strip()
    major = (root / '.local-runtime/postgres-data/PG_VERSION').read_text().strip()
    if not re.search(r'PostgreSQL\) ' + re.escape(major) + r'(?:\.|$)', control_version):
        raise RuntimeError('Control utility major version does not match the project database')
    database_status = validate_snapshot(args.db_snapshot,
        major, control_tool)
    database_status['control_utility_version'] = control_version

    if args.database_kind == 'docker' and not args.safe_release:
        raise RuntimeError('Docker release snapshots require --safe-release to avoid including the separate native data')
    if args.database_kind == 'docker':
        receipt = json.loads((root / 'docs/stabilization-docker-snapshot.json').read_text(encoding='utf-8'))
        if (receipt.get('status') != 'passed' or not receipt.get('originalRestored')
                or receipt.get('releaseCopyHasUsers') is not False
                or receipt.get('releaseCopyRolePasswordCount') != 0
                or receipt.get('comparedPublicTables', 0) < 1
                or Path(receipt.get('snapshot', '')).resolve() != args.db_snapshot.resolve()):
            raise RuntimeError('Credential-free Docker snapshot receipt is incomplete or mismatched')
    entries = inventory(root, release_excluded if args.safe_release else None)
    snapshot = inventory(args.db_snapshot)
    database_prefix = '.local-runtime/docker/postgres-data/' if args.database_kind == 'docker' else '.local-runtime/postgres-data/'
    entries = [entry for entry in entries if not entry[0].startswith(database_prefix)]
    entries.extend((database_prefix + name, path, stat) for name, path, stat in snapshot)
    entries.sort(key=lambda entry: entry[0])
    secrets = configured_secrets(root) if args.safe_release else []
    total_bytes = sum(stat[0] for _, _, stat in entries if stat)
    print(f"Including {len(entries):,} entries; {total_bytes / 1024**2:.2f} MiB before compression", flush=True)
    manifest = []
    prefix = "skillbridge-ai/"
    started = time.monotonic()
    last_update = started
    metadata = []
    with zipfile.ZipFile(pending, "x", compression=zipfile.ZIP_DEFLATED,
                         compresslevel=9, allowZip64=True) as archive:
        for index, (name, path, expected) in enumerate(entries, 1):
            if expected is None:
                archive.writestr(prefix + name, b"")
                continue
            digest = hashlib.sha256()
            size = 0
            info = zipfile.ZipInfo.from_file(path, arcname=prefix + name)
            info.compress_type = zipfile.ZIP_DEFLATED
            info._compresslevel = 9
            with path.open("rb") as source, archive.open(info, "w", force_zip64=True) as target:
                for chunk in scan_secrets(stream_chunks(source), secrets):
                    digest.update(chunk)
                    size += len(chunk)
                    target.write(chunk)
            after = path.stat()
            if (after.st_size, after.st_mtime_ns) != expected or size != expected[0]:
                raise RuntimeError(f"File changed during packaging: {name}")
            manifest.append({"path": prefix + name, "bytes": size, "sha256": digest.hexdigest()})
            now = time.monotonic()
            if now - last_update >= 20:
                print(f"Packed {index:,}/{len(entries):,} entries ({now - started:.0f}s)", flush=True)
                last_update = now
        manifest_document = {
            "format": 1,
            "includes_hidden_and_ignored_files": True,
            "delivery_policy": 'credential-free release' if args.safe_release else 'private complete backup',
            "database_kind": args.database_kind,
            "database": "Offline PostgreSQL snapshot; services must be stopped before restoring",
            "workspace_links": "Expanded into regular directories for portability",
            "files": manifest,
        }
        manifest_digest = hashlib.sha256()
        manifest_size = 0
        with archive.open('PACKAGE-MANIFEST.json', 'w') as target:
            for part in json.JSONEncoder(indent=2).iterencode(manifest_document):
                chunk = part.encode('utf-8')
                target.write(chunk); manifest_digest.update(chunk); manifest_size += len(chunk)
        metadata.append({'path': 'PACKAGE-MANIFEST.json', 'bytes': manifest_size, 'sha256': manifest_digest.hexdigest()})
        readme = (
            "SkillBridge AI - complete updated project backup\n\n"
            "The skillbridge-ai folder contains current source, updates, audit reports,\n"
            "dependencies, hidden files, Git history, local configuration and database.\n"
            "No source folders or ignored project files were deliberately excluded.\n"
            "The database was copied while stopped. Workspace junctions are expanded.\n"
            "Keep this archive private: .env and local data are included.\n"
            "For setup, read skillbridge-ai/README.md and the audit reports in skillbridge-ai/docs/.\n"
            "Latest validation: skillbridge-ai/docs/readiness-final-remediation-report.md.\n"
            "Python virtual environments may need recreation after moving folders.\n"
            "PACKAGE-MANIFEST.json records every included file size and SHA-256 hash.\n"
            "PACKAGE-VERIFICATION.json records the verification contract and snapshot state.\n"
            "The final archive SHA-256 is printed after finalization; it cannot hash itself.\n"
        ).encode('utf-8')
        if args.safe_release:
            readme = (
                'SkillBridge AI - credential-free complete source release\n\n'
                'Includes current source, reports, dependencies, safe hidden files and a verified clean database snapshot.\n'
                'Read the snapshot receipt for its original date and whether it was retained from a previous release.\n'
                'Private .env files, Git history, native private databases, logs, caches and generated frontend outputs are excluded.\n'
                'Original workspace configuration and native data are preserved outside this delivery.\n'
                'Copy .env.example to .env and supply your own passwords/API keys; Docker generates its own JWT secret.\n'
                'The current Docker database is separate from the older native database; native accounts were not imported.\n'
                'The offline Docker PostgreSQL 18 copy is for Linux PostgreSQL only; do not use it with the Windows native runtime.\n'
                'Use README.md for the portable logical Docker backup restore procedure on a fresh empty target.\n'
                'Read docs/final-pending-work-completion.md for current scope and remaining manual acceptance.\n'
                'PACKAGE-MANIFEST.json lists every included file hash. PACKAGE-VERIFICATION.json records archive gates.\n'
                'The final whole-ZIP SHA-256 is delivered separately because a ZIP cannot contain its own hash.\n'
            ).encode('utf-8')
        archive.writestr('PACKAGE-README.txt', readme)
        metadata.append({'path': 'PACKAGE-README.txt', 'bytes': len(readme), 'sha256': hashlib.sha256(readme).hexdigest()})
        verification = json.dumps({'format': 1, 'payload_files': len(manifest),
            'entry_count': len(entries) + 3, 'manifest_sha256': manifest_digest.hexdigest(),
            'snapshot': database_status, 'strict_size_limit_bytes': 512_000_000,
            'required_project_files': list(REQUIRED_PROJECT_FILES),
            'delivery_policy': 'credential-free release' if args.safe_release else 'private complete backup',
            'database_kind': args.database_kind,
            'configured_credential_scan': bool(args.safe_release),
            'verification': 'All payload hashes, exact entry set and every member CRC must pass before publication',
            'prepared_at_utc': datetime.now(timezone.utc).isoformat()}, indent=2).encode('utf-8')
        archive.writestr('PACKAGE-VERIFICATION.json', verification)
        metadata.append({'path': 'PACKAGE-VERIFICATION.json', 'bytes': len(verification), 'sha256': hashlib.sha256(verification).hexdigest()})

    print("Verifying every archived file against its SHA-256 manifest...", flush=True)
    expected_names = [prefix + name for name, _, _ in entries] + [item['path'] for item in metadata]
    def independently_verify(candidate):
        subprocess.run([os.sys.executable, str(root / 'scripts/verify-release-archive.py'),
                        '--archive', str(candidate), '--snapshot', str(args.db_snapshot)], check=True)

    receipt = publish_archive(pending, output, manifest + metadata, expected_names,
        independently_verify if args.safe_release and args.database_kind == 'docker' else None)
    receipt['database_snapshot_verification'] = database_status
    print(json.dumps(receipt, indent=2), flush=True)


if __name__ == "__main__":
    main()
