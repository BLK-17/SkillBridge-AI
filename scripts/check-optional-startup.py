"""Start each real optional server locally, check HTTP health, stop owned processes."""
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
server_env = os.environ.copy()
for setting in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'NUMEXPR_NUM_THREADS'):
    server_env.setdefault(setting, '1')
PREFIX = os.environ.get('READINESS_EVIDENCE_PREFIX', 'remediation')
if not re.fullmatch(r'[a-z0-9-]{1,40}', PREFIX):
    raise ValueError('Invalid evidence prefix')
results = []
for app in ['genai_studio', 'rag_chatbot']:
    with socket.socket() as reservation:
        reservation.bind(('127.0.0.1', 0))
        port = reservation.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix='skillbridge-streamlit-', ignore_cleanup_errors=True) as logs:
        with (Path(logs) / 'server.log').open('w') as output:
            child = subprocess.Popen([sys.executable, '-m', 'streamlit', 'run',
                str(ROOT / 'services' / app / 'app.py'), '--server.address', '127.0.0.1',
                '--server.port', str(port), '--server.headless', 'true', '--browser.gatherUsageStats', 'false'],
                cwd=ROOT, env=server_env, stdout=output, stderr=subprocess.STDOUT,
                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            try:
                started = time.monotonic()
                while time.monotonic() - started < 30:
                    if child.poll() is not None:
                        raise RuntimeError(f'{app} exited during startup; see its local startup log')
                    try:
                        with urllib.request.urlopen(f'http://127.0.0.1:{port}/_stcore/health', timeout=2) as response:
                            body = response.read(128).decode()
                            if response.status == 200 and body == 'ok':
                                results.append({'application': app, 'http': 200, 'health_body': body,
                                    'loopback_only': True, 'startup_seconds': round(time.monotonic() - started, 2),
                                    'physical_browser_test': False})
                                break
                    except OSError:
                        pass
                    time.sleep(0.2)
                else:
                    raise RuntimeError(f'{app} did not become healthy within 30 seconds')
            finally:
                if sys.platform == 'win32' and child.poll() is None:
                    # The Windows venv redirector owns a real interpreter child.
                    # Terminate only this spawned process tree, not other servers.
                    subprocess.run(['taskkill', '/PID', str(child.pid), '/T', '/F'],
                        capture_output=True, check=False, creationflags=subprocess.CREATE_NO_WINDOW)
                else:
                    child.terminate()
                try:
                    child.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    child.kill(); child.wait(timeout=5)
                if results and results[-1]['application'] == app:
                    results[-1]['owned_process_stopped'] = child.poll() is not None
                    try:
                        urllib.request.urlopen(f'http://127.0.0.1:{port}/_stcore/health', timeout=0.5).close()
                    except OSError:
                        results[-1]['listener_stopped'] = True
                    else:
                        raise RuntimeError(f'{app} test listener remained active after owned process cleanup')
(ROOT / f'docs/{PREFIX}-optional-server-check.json').write_text(json.dumps(results, indent=2) + '\n', encoding='utf-8')
print(json.dumps(results, indent=2))
