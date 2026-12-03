"""Run supported Python tests, consistency checks and real dependency audits."""
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
CORE = ROOT / 'services/ai/venv/Scripts/python.exe'
OPTIONAL = ROOT / '.local-runtime/optional-python/Scripts/python.exe'
AUDITOR = ROOT / '.local-runtime/audit-python'
env = {**os.environ, 'PYTHONDONTWRITEBYTECODE': '1', 'OPENBLAS_NUM_THREADS': '1',
       'OMP_NUM_THREADS': '1', 'MKL_NUM_THREADS': '1', 'NUMEXPR_NUM_THREADS': '1'}
results = []

def run(name, executable, args, cwd=ROOT, extra=None):
    command = [str(executable), *map(str, args)]
    result = subprocess.run(command, cwd=cwd, env={**env, **(extra or {})},
                            capture_output=True, text=True, timeout=300)
    (ROOT / f'docs/stabilization-{name}.txt').write_text(result.stdout + result.stderr, encoding='utf-8')
    results.append({'name': name, 'command': command, 'cwd': str(cwd), 'exit': result.returncode})
    (ROOT / 'docs/stabilization-python-results.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
    print(f'{name}: exit {result.returncode}', flush=True)

run('core', CORE, ['-m', 'unittest', '-v', 'test_main'], ROOT / 'services/ai')
run('retrieval', CORE, ['-m', 'unittest', '-v', 'test_retrieval'], ROOT / 'services/rag_chatbot')
run('optional', OPTIONAL, ['scripts/test-optional-apps.py', '-v'])
run('core-pip-check', CORE, ['-m', 'pip', 'check'])
run('optional-pip-check', OPTIONAL, ['-m', 'pip', 'check'])
for name, packages in [('core', ROOT / 'services/ai/venv/Lib/site-packages'),
                       ('optional', ROOT / '.local-runtime/optional-python/Lib/site-packages'),
                       ('tool', AUDITOR)]:
    run(f'{name}-python-audit', OPTIONAL,
        ['-m', 'pip_audit', '--path', packages, '--format=json', '--progress-spinner=off',
         '--output', ROOT / f'docs/stabilization-{name}-python-audit.json'],
        extra={'PYTHONPATH': str(AUDITOR)})
raise SystemExit(int(any(result['exit'] != 0 for result in results)))
