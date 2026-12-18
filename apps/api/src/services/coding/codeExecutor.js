import vm from 'node:vm';
import { spawnSync } from 'node:child_process';

const EXECUTION_TIMEOUT_MS = 1200;
const FORBIDDEN_JS_PATTERNS = /\b(process|require|import|globalThis|Function|eval|child_process|fs|net|http)\b/;
const FORBIDDEN_PY_PATTERNS = /\b(import\s+os|import\s+sys|import\s+subprocess|import\s+socket|__import__|open\s*\(|exec\s*\(|eval\s*\()\b/;

function deepEqualJson(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function executeJavaScriptIsolated(code, entryFunction, testCases) {
    const startMs = Date.now();
    if (typeof code !== 'string' || !code.trim() || code.length > 32000) {
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: 0, testResults: [], error: 'Code is empty or exceeds size limit.' };
    }
    if (FORBIDDEN_JS_PATTERNS.test(code)) {
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: 0, testResults: [], error: 'Disallowed global or I/O reference in sandboxed JavaScript.' };
    }

    const sandbox = Object.create(null);
    sandbox.Math = Math;
    sandbox.JSON = JSON;
    sandbox.Array = Array;
    sandbox.Object = Object;
    sandbox.Map = Map;
    sandbox.Set = Set;
    sandbox.Number = Number;
    sandbox.String = String;
    sandbox.Boolean = Boolean;

    const context = vm.createContext(sandbox, {
        codeGeneration: { strings: false, wasm: false }
    });

    try {
        vm.runInContext(`${code}\n;globalThis.__sb_entry = typeof ${entryFunction} === 'function' ? ${entryFunction} : null;`, context, {
            timeout: EXECUTION_TIMEOUT_MS
        });
    } catch (err) {
        const isTimeout = /timed out/i.test(String(err?.message || ''));
        return {
            status: isTimeout ? 'time_limit_exceeded' : 'runtime_error',
            passedCount: 0,
            totalCount: testCases.length,
            runtimeMs: Date.now() - startMs,
            testResults: [],
            error: String(err?.message || 'Compilation error').slice(0, 300)
        };
    }

    if (!context.__sb_entry) {
        return {
            status: 'runtime_error',
            passedCount: 0,
            totalCount: testCases.length,
            runtimeMs: Date.now() - startMs,
            testResults: [],
            error: `Expected function "${entryFunction}" to be defined.`
        };
    }

    const testResults = [];
    let passedCount = 0;

    for (let idx = 0; idx < testCases.length; idx += 1) {
        const tc = testCases[idx];
        try {
            const argsJson = JSON.stringify(tc.args || []);
            const actualJson = vm.runInContext(
                `JSON.stringify(__sb_entry(...JSON.parse(${JSON.stringify(argsJson)})))`,
                context,
                { timeout: EXECUTION_TIMEOUT_MS }
            );
            const actual = actualJson !== undefined ? JSON.parse(actualJson) : null;
            const passed = deepEqualJson(actual, tc.expected);
            if (passed) passedCount += 1;
            testResults.push({
                index: idx + 1,
                hidden: Boolean(tc.hidden),
                passed,
                ...(tc.hidden ? {} : { input: tc.args, expected: tc.expected, actual })
            });
        } catch (err) {
            const isTimeout = /timed out/i.test(String(err?.message || ''));
            testResults.push({
                index: idx + 1,
                hidden: Boolean(tc.hidden),
                passed: false,
                error: String(err?.message || 'Runtime failure').slice(0, 200)
            });
            if (isTimeout) {
                return {
                    status: 'time_limit_exceeded',
                    passedCount,
                    totalCount: testCases.length,
                    runtimeMs: Date.now() - startMs,
                    testResults,
                    error: 'Time limit exceeded'
                };
            }
        }
    }

    return {
        status: passedCount === testCases.length ? 'accepted' : 'wrong_answer',
        passedCount,
        totalCount: testCases.length,
        runtimeMs: Math.max(1, Date.now() - startMs),
        testResults,
        error: null
    };
}

function executePythonIsolated(code, entryFunction, testCases) {
    const startMs = Date.now();
    if (typeof code !== 'string' || !code.trim() || code.length > 32000) {
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: 0, testResults: [], error: 'Code is empty or exceeds size limit.' };
    }
    if (FORBIDDEN_PY_PATTERNS.test(code)) {
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: 0, testResults: [], error: 'Disallowed system import or file/network call in sandboxed Python.' };
    }

    const harness = [
        'import json, sys',
        code,
        `fn = globals().get(${JSON.stringify(entryFunction)})`,
        'if not callable(fn):',
        `    print(json.dumps({"error": "Missing function ${entryFunction}"}))`,
        '    sys.exit(0)',
        `cases = json.loads(${JSON.stringify(JSON.stringify(testCases))})`,
        'results = []',
        'passed = 0',
        'for idx, tc in enumerate(cases):',
        '    try:',
        '        actual = fn(*tc.get("args", []))',
        '        ok = actual == tc.get("expected")',
        '        if ok: passed += 1',
        '        entry = {"index": idx + 1, "hidden": bool(tc.get("hidden")), "passed": ok}',
        '        if not entry["hidden"]:',
        '            entry["input"] = tc.get("args")',
        '            entry["expected"] = tc.get("expected")',
        '            entry["actual"] = actual',
        '        results.append(entry)',
        '    except Exception as ex:',
        '        results.append({"index": idx + 1, "hidden": bool(tc.get("hidden")), "passed": False, "error": str(ex)[:200]})',
        'print(json.dumps({"passedCount": passed, "totalCount": len(cases), "testResults": results}))'
    ].join('\n');

    const pyExe = process.platform === 'win32' ? 'py' : 'python3';
    const args = process.platform === 'win32' ? ['-3', '-I', '-c', harness] : ['-I', '-c', harness];
    const run = spawnSync(pyExe, args, {
        encoding: 'utf8',
        timeout: 2500,
        windowsHide: true,
        env: { PATH: process.env.PATH || '' }
    });

    if (run.error) {
        if (run.error.code === 'ETIMEDOUT') {
            return { status: 'time_limit_exceeded', passedCount: 0, totalCount: testCases.length, runtimeMs: Date.now() - startMs, testResults: [], error: 'Python execution timed out.' };
        }
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: Date.now() - startMs, testResults: [], error: `Python sandbox unavailable: ${run.error.message}` };
    }

    if (run.status !== 0) {
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: Date.now() - startMs, testResults: [], error: String(run.stderr || 'Python runtime error').slice(0, 300) };
    }

    try {
        const parsed = JSON.parse(String(run.stdout || '').trim().split(/\r?\n/).pop() || '{}');
        if (parsed.error) {
            return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: Date.now() - startMs, testResults: [], error: parsed.error };
        }
        const passedCount = Number(parsed.passedCount || 0);
        const totalCount = Number(parsed.totalCount || testCases.length);
        return {
            status: passedCount === totalCount ? 'accepted' : 'wrong_answer',
            passedCount,
            totalCount,
            runtimeMs: Math.max(1, Date.now() - startMs),
            testResults: Array.isArray(parsed.testResults) ? parsed.testResults : [],
            error: null
        };
    } catch {
        return { status: 'runtime_error', passedCount: 0, totalCount: testCases.length, runtimeMs: Date.now() - startMs, testResults: [], error: 'Malformed runner output.' };
    }
}

export function executeCodeInSandbox({ language = 'javascript', code = '', entryFunction = 'solution', testCases = [] }) {
    const lang = String(language || 'javascript').trim().toLowerCase();
    if (lang === 'javascript') {
        return executeJavaScriptIsolated(code, entryFunction, testCases);
    }
    if (lang === 'python') {
        return executePythonIsolated(code, entryFunction, testCases);
    }
    return {
        status: 'runtime_error',
        passedCount: 0,
        totalCount: testCases.length,
        runtimeMs: 0,
        testResults: [],
        error: `Unsupported language "${lang}" for live sandbox execution.`
    };
}
