import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLanguageSpec, resolvePythonInvocation } from './languageRegistry.js';
import { executeSqlIsolated } from './sqlSandbox.js';
import { defaultExecutionQueue } from './executionQueue.js';

const WORKER_SCRIPT = fileURLToPath(new URL('./judgeWorker.js', import.meta.url));
const FORBIDDEN_PY_PATTERNS = /\b(import\s+os|import\s+sys|import\s+subprocess|import\s+socket|import\s+ctypes|__import__|open\s*\(|exec\s*\(|eval\s*\()\b/;
const MAX_OUTPUT_BYTES = 32768;

// Strictly strips ALL private/hidden test classifications, labels, raw traces, and details from student responses.
export function sanitizeResultForStudent(result, { mode = 'run', includeAdminDetails = false } = {}) {
    if (!result || typeof result !== 'object') return result;
    if (includeAdminDetails) return result;

    const totalCount = Number(result.totalCount ?? 0);
    const passedCount = Number(result.passedCount ?? 0);
    const executedCount = Number(result.executedCount ?? (Array.isArray(result.testResults) ? result.testResults.length : totalCount));
    const rawTests = Array.isArray(result.testResults) ? result.testResults : [];

    // During public 'run', show only public sample cases; during 'submit', return zero per-case private disclosures.
    const visibleResults = mode === 'run'
        ? rawTests
            .filter((tc) => !tc.hidden)
            .map((tc) => ({
                index: tc.index,
                passed: Boolean(tc.passed),
                verdict: tc.verdict || (tc.passed ? 'accepted' : 'wrong_answer'),
                input: tc.input,
                expected: tc.expected,
                actual: tc.actual,
                ...(tc.error ? { error: tc.error } : {})
            }))
        : [];

    const hasMeasuredMemory = result.memoryMeasured === true || (Number.isFinite(Number(result.memoryKb)) && Number(result.memoryKb) > 0 && result.memoryMeasured !== false);
    const rawMemKb = hasMeasuredMemory ? Number(result.memoryKb) : null;

    return {
        status: result.status,
        verdict: result.verdict || result.status,
        passedCount,
        executedCount,
        totalCount,
        progressPct: Number(result.progressPct ?? (totalCount > 0 ? Math.round((executedCount / totalCount) * 100) : 100)),
        runtimeMs: Number(result.runtimeMs || 0),
        memoryKb: Number.isFinite(rawMemKb) && rawMemKb > 0 ? rawMemKb : null,
        memoryMeasured: Boolean(Number.isFinite(rawMemKb) && rawMemKb > 0),
        weightedScore: Number(result.weightedScore || 0),
        weightedTotal: Number(result.weightedTotal || totalCount),
        runtimeVersion: result.runtimeVersion || null,
        error: result.error || null,
        ...(result.customResult ? { customResult: result.customResult } : {}),
        ...(result.stdout && mode === 'run' ? { stdout: result.stdout } : {}),
        ...(mode === 'run' ? { testResults: visibleResults } : {})
    };
}

function minimalWorkerEnv() {
    return {
        PATH: process.env.PATH || '',
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
        ...(process.env.TEMP ? { TEMP: process.env.TEMP } : {})
    };
}

function stitchDriverCode(language, studentCode, driverCodeMap = {}) {
    const customDriver = driverCodeMap?.[language];
    if (!customDriver || typeof customDriver !== 'string') {
        return studentCode;
    }
    if (language === 'cpp' || language === 'c') {
        if (/\bint\s+main\s*\(/.test(studentCode)) return studentCode;
        return customDriver.replace('{{STUDENT_CODE}}', studentCode);
    }
    if (language === 'java') {
        if (/\bpublic\s+class\s+Main\b/.test(studentCode)) return studentCode;
        return customDriver.replace('{{STUDENT_CODE}}', studentCode);
    }
    if (['go', 'rust', 'csharp', 'kotlin', 'swift'].includes(language) && customDriver.includes('{{STUDENT_CODE}}')) {
        return customDriver.replace('{{STUDENT_CODE}}', studentCode);
    }
    return studentCode;
}

function parseProgressMarkers(stderrChunk, onProgress) {
    if (typeof onProgress !== 'function') return '';
    const keepLines = [];
    for (const line of String(stderrChunk || '').split(/\r?\n/)) {
        if (line.startsWith('__SB_PROGRESS__:')) {
            try {
                onProgress(JSON.parse(line.slice('__SB_PROGRESS__:'.length)));
            } catch { /* ignore malformed marker */ }
        } else if (line) {
            keepLines.push(line);
        }
    }
    return keepLines.join('\n');
}

function hasGnuTimeBinary() {
    return process.platform !== 'win32' && fs.existsSync('/usr/bin/time');
}

function runMeasuredProcess(cmd, args, { cwd, input, timeout }) {
    const useTime = hasGnuTimeBinary();
    const finalCmd = useTime ? '/usr/bin/time' : cmd;
    const finalArgs = useTime ? ['-f', '__SB_MEM_KB__:%M', cmd, ...args] : args;
    const run = spawnSync(finalCmd, finalArgs, {
        cwd,
        input,
        encoding: 'utf8',
        timeout,
        maxBuffer: MAX_OUTPUT_BYTES,
        windowsHide: true,
        env: minimalWorkerEnv()
    });
    let memoryKb = null;
    let cleanStderr = String(run.stderr || '');
    if (useTime) {
        const match = cleanStderr.match(/__SB_MEM_KB__:(\d+)/);
        if (match) {
            memoryKb = Number(match[1]) || null;
            cleanStderr = cleanStderr.replace(/__SB_MEM_KB__:\d+\s*/g, '').trim();
        }
    }
    return { ...run, stderr: cleanStderr, memoryKb };
}

function executeWorkerSubprocessSync({ language, code, entryFunction, testCases, timeLimitMs, memoryLimitMb, checkerMode, customInput }) {
    const totalCount = testCases.length;
    const spec = getLanguageSpec(language);
    if (!spec || !spec.runtimeAvailable) {
        return {
            status: 'infrastructure_unavailable',
            verdict: 'infrastructure_unavailable',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: spec?.version || 'Unavailable',
            testResults: [],
            error: spec?.blockerReason || `${language} runtime is unavailable.`
        };
    }

    const maxHeap = Math.max(32, Math.min(256, Number(memoryLimitMb) || 64));
    const timeout = Math.max(1500, Math.min(10000, (Number(timeLimitMs) || 1500) + 1500));

    const run = spawnSync(
        process.execPath,
        [`--max-old-space-size=${maxHeap}`, WORKER_SCRIPT],
        {
            input: JSON.stringify({ language, code, entryFunction, testCases, timeLimitMs, memoryLimitMb, checkerMode, customInput }),
            encoding: 'utf8',
            timeout,
            maxBuffer: 512 * 1024,
            windowsHide: true,
            env: minimalWorkerEnv()
        }
    );

    if (run.error) {
        const isTimeout = run.error.code === 'ETIMEDOUT';
        const verdict = isTimeout ? 'time_limit_exceeded' : 'internal_judge_error';
        return {
            status: verdict,
            verdict,
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: timeout,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: spec?.version || null,
            testResults: [],
            error: isTimeout ? 'Worker process exceeded wall-clock timeout.' : run.error.message
        };
    }

    try {
        const parsed = JSON.parse(String(run.stdout || '').trim() || '{}');
        const memVal = Number(parsed.memoryKb);
        return {
            ...parsed,
            memoryKb: Number.isFinite(memVal) && memVal > 0 ? memVal : null,
            memoryMeasured: Number.isFinite(memVal) && memVal > 0,
            runtimeVersion: spec?.version || null
        };
    } catch {
        return {
            status: 'internal_judge_error',
            verdict: 'internal_judge_error',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: spec?.version || null,
            testResults: [],
            error: String(run.stderr || 'Malformed judge worker output').slice(0, 300)
        };
    }
}

function executeWorkerSubprocessAsync({ language, code, entryFunction, testCases, timeLimitMs, memoryLimitMb, checkerMode, customInput, onProgress }) {
    const totalCount = testCases.length;
    const spec = getLanguageSpec(language);
    if (!spec || !spec.runtimeAvailable) {
        return Promise.resolve({
            status: 'infrastructure_unavailable',
            verdict: 'infrastructure_unavailable',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: spec?.version || 'Unavailable',
            testResults: [],
            error: spec?.blockerReason || `${language} runtime is unavailable.`
        });
    }

    const maxHeap = Math.max(32, Math.min(256, Number(memoryLimitMb) || 64));
    const timeout = Math.max(1500, Math.min(10000, (Number(timeLimitMs) || 1500) + 1500));

    return new Promise((resolve) => {
        const child = spawn(
            process.execPath,
            [`--max-old-space-size=${maxHeap}`, WORKER_SCRIPT],
            { windowsHide: true, env: minimalWorkerEnv(), stdio: ['pipe', 'pipe', 'pipe'] }
        );

        let stdout = '';
        let stderr = '';
        let settled = false;
        const finish = (res) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            const memVal = Number(res.memoryKb);
            resolve({
                ...res,
                memoryKb: Number.isFinite(memVal) && memVal > 0 ? memVal : null,
                memoryMeasured: Number.isFinite(memVal) && memVal > 0,
                runtimeVersion: spec?.version || null
            });
        };

        const timer = setTimeout(() => {
            try { child.kill('SIGKILL'); } catch { /* ignore */ }
            finish({
                status: 'time_limit_exceeded',
                verdict: 'time_limit_exceeded',
                passedCount: 0,
                executedCount: 0,
                totalCount,
                progressPct: 100,
                runtimeMs: timeout,
                memoryKb: null,
                weightedScore: 0,
                testResults: [],
                error: 'Worker process exceeded time limit.'
            });
        }, timeout);

        child.stdout.on('data', (chunk) => {
            stdout += chunk;
            if (Buffer.byteLength(stdout, 'utf8') > 512 * 1024) {
                try { child.kill('SIGKILL'); } catch { /* ignore */ }
                finish({
                    status: 'output_limit_exceeded',
                    verdict: 'output_limit_exceeded',
                    passedCount: 0,
                    executedCount: 0,
                    totalCount,
                    progressPct: 100,
                    runtimeMs: 0,
                    memoryKb: null,
                    weightedScore: 0,
                    testResults: [],
                    error: 'Worker output limit exceeded.'
                });
            }
        });

        child.stderr.on('data', (chunk) => {
            const leftover = parseProgressMarkers(chunk, onProgress);
            if (leftover && stderr.length < 4000) stderr += `${leftover}\n`;
        });

        child.once('error', (err) => {
            finish({
                status: 'internal_judge_error',
                verdict: 'internal_judge_error',
                passedCount: 0,
                executedCount: 0,
                totalCount,
                progressPct: 100,
                runtimeMs: 0,
                memoryKb: null,
                weightedScore: 0,
                testResults: [],
                error: err.message
            });
        });

        child.once('close', () => {
            try {
                finish(JSON.parse(stdout.trim() || '{}'));
            } catch {
                finish({
                    status: 'internal_judge_error',
                    verdict: 'internal_judge_error',
                    passedCount: 0,
                    executedCount: 0,
                    totalCount,
                    progressPct: 100,
                    runtimeMs: 0,
                    memoryKb: null,
                    weightedScore: 0,
                    testResults: [],
                    error: stderr.slice(0, 300) || 'Malformed worker JSON'
                });
            }
        });

        child.stdin.end(JSON.stringify({ language, code, entryFunction, testCases, timeLimitMs, memoryLimitMb, checkerMode, customInput }));
    });
}

function executePythonIsolated({ code, entryFunction, testCases, timeLimitMs = 2500, checkerMode = 'exact', customInput = null, onProgress = null }) {
    const startMs = Date.now();
    const totalCount = testCases.length;
    const spec = getLanguageSpec('python');

    if (typeof code !== 'string' || !code.trim() || code.length > 32000) {
        return { status: 'compilation_error', verdict: 'compilation_error', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: 0, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: 'Code is empty or exceeds size limit.' };
    }
    if (FORBIDDEN_PY_PATTERNS.test(code)) {
        return { status: 'runtime_error', verdict: 'runtime_error', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: 0, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: 'Disallowed system import or file/network call in sandboxed Python.' };
    }

    const pyInv = resolvePythonInvocation();
    if (!pyInv) {
        return { status: 'infrastructure_unavailable', verdict: 'infrastructure_unavailable', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: 0, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: 'Unavailable', testResults: [], error: 'Python 3 isolated runtime unavailable on host.' };
    }

    const casesPayload = testCases.map((tc, idx) => ({
        index: idx + 1,
        id: tc.id || `tc-${idx + 1}`,
        hidden: Boolean(tc.hidden ?? tc.is_hidden),
        weight: Number(tc.weight || 1),
        args: tc.args ?? tc.input_data ?? [],
        expected: tc.expected !== undefined ? tc.expected : tc.expected_output
    }));

    const harness = [
        'import io, json, sys, tracemalloc',
        'payload = json.loads(sys.stdin.read())',
        'user_code = payload["code"]',
        'entry = payload["entryFunction"]',
        'cases = payload["cases"]',
        'checker = payload.get("checkerMode", "exact")',
        'custom_raw = payload.get("customInput")',
        'ns = {}',
        'try:',
        '    compile(user_code, "<submission>", "exec")',
        'except SyntaxError as sx:',
        '    print(json.dumps({"compileError": f"{sx.msg} (line {sx.lineno})"}))',
        '    sys.exit(0)',
        'tracemalloc.start()',
        'buf = io.StringIO()',
        'old_stdout = sys.stdout',
        'sys.stdout = buf',
        'try:',
        '    exec(user_code, ns)',
        '    fn = ns.get(entry)',
        '    if not callable(fn) and "Solution" in ns and isinstance(ns["Solution"], type):',
        '        inst = ns["Solution"]()',
        '        fn = getattr(inst, entry, None)',
        '    if not callable(fn):',
        '        sys.stdout = old_stdout',
        '        print(json.dumps({"compileError": f"Expected function or Solution.{entry}() to be defined."}))',
        '        sys.exit(0)',
        '    def match_val(a, e):',
        '        if checker == "float_tolerance" and isinstance(a, (int, float)) and isinstance(e, (int, float)):',
        '            return abs(a - e) <= 1e-6',
        '        if checker == "unordered" and isinstance(a, list) and isinstance(e, list):',
        '            return sorted([json.dumps(x, sort_keys=True) for x in a]) == sorted([json.dumps(x, sort_keys=True) for x in e])',
        '        return a == e',
        '    results = []',
        '    passed = 0',
        '    executed = 0',
        '    weighted_earned = 0',
        '    weighted_total = 0',
        '    first_err = None',
        '    stride = max(1, min(12, len(cases) // 4 or 1))',
        '    for tc in cases:',
        '        hidden = bool(tc.get("hidden"))',
        '        weight = int(tc.get("weight") or 1)',
        '        weighted_total += weight',
        '        executed += 1',
        '        try:',
        '            actual = fn(*tc.get("args", []))',
        `            if len(buf.getvalue().encode("utf-8")) > ${MAX_OUTPUT_BYTES}:`,
        '                raise RuntimeError("OUTPUT_LIMIT_EXCEEDED")',
        '            ok = match_val(actual, tc.get("expected"))',
        '            if ok:',
        '                passed += 1',
        '                weighted_earned += weight',
        '            entry_row = {"index": tc["index"], "testCaseId": tc["id"], "hidden": hidden, "passed": ok, "verdict": "accepted" if ok else "wrong_answer", "weight": weight}',
        '            if not hidden:',
        '                entry_row["input"] = tc.get("args")',
        '                entry_row["expected"] = tc.get("expected")',
        '                entry_row["actual"] = actual',
        '            results.append(entry_row)',
        '        except Exception as ex:',
        '            msg = str(ex)[:200]',
        '            if msg == "OUTPUT_LIMIT_EXCEEDED":',
        '                sys.stdout = old_stdout',
        '                print(json.dumps({"ole": True, "passedCount": passed, "executedCount": executed, "totalCount": len(cases), "weightedScore": weighted_earned, "testResults": results}))',
        '                sys.exit(0)',
        '            if first_err is None and not hidden: first_err = msg',
        '            erow = {"index": tc["index"], "testCaseId": tc["id"], "hidden": hidden, "passed": False, "verdict": "runtime_error", "weight": weight}',
        '            if not hidden: erow["error"] = msg',
        '            results.append(erow)',
        '        if executed % stride == 0 or executed == len(cases):',
        '            sys.stderr.write("__SB_PROGRESS__:" + json.dumps({"executedCount": executed, "passedCount": passed, "totalCount": len(cases)}) + "\\n")',
        '            sys.stderr.flush()',
        '    custom_res = None',
        '    if isinstance(custom_raw, str) and custom_raw.strip():',
        '        try:',
        '            cval = json.loads(custom_raw)',
        '            cargs = cval if isinstance(cval, list) else [cval]',
        '            custom_res = {"ok": True, "output": fn(*cargs), "stdout": buf.getvalue()[:500]}',
        '        except Exception as ex:',
        '            custom_res = {"ok": False, "error": str(ex)[:200]}',
        '    _, peak = tracemalloc.get_traced_memory()',
        '    tracemalloc.stop()',
        '    sys.stdout = old_stdout',
        '    print(json.dumps({"passedCount": passed, "executedCount": executed, "totalCount": len(cases), "weightedScore": weighted_earned, "weightedTotal": weighted_total, "memoryKb": max(1, int(peak / 1024)), "testResults": results, "customResult": custom_res, "stdout": buf.getvalue()[:500], "firstError": first_err}))',
        'except Exception as top_ex:',
        '    sys.stdout = old_stdout',
        '    print(json.dumps({"error": str(top_ex)[:300]}))'
    ].join('\n');

    const timeout = Math.max(1000, Math.min(8000, Number(timeLimitMs) || 2500));
    const run = spawnSync(pyInv.exe, [...pyInv.baseArgs, '-c', harness], {
        input: JSON.stringify({ code, entryFunction, cases: casesPayload, checkerMode, customInput }),
        encoding: 'utf8',
        timeout,
        maxBuffer: 512 * 1024,
        windowsHide: true,
        env: minimalWorkerEnv()
    });

    if (run.stderr) parseProgressMarkers(run.stderr, onProgress);

    if (run.error) {
        if (run.error.code === 'ETIMEDOUT') {
            return { status: 'time_limit_exceeded', verdict: 'time_limit_exceeded', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: timeout, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: 'Python execution timed out.' };
        }
        return { status: 'infrastructure_unavailable', verdict: 'infrastructure_unavailable', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: Date.now() - startMs, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: `Python sandbox unavailable: ${run.error.message}` };
    }

    if (run.status !== 0 && !String(run.stdout || '').trim()) {
        return { status: 'runtime_error', verdict: 'runtime_error', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: Date.now() - startMs, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: String(run.stderr || 'Python runtime error').slice(0, 300) };
    }

    try {
        const parsed = JSON.parse(String(run.stdout || '').trim().split(/\r?\n/).pop() || '{}');
        if (parsed.compileError) {
            return { status: 'compilation_error', verdict: 'compilation_error', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: Math.max(1, Date.now() - startMs), memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: parsed.compileError };
        }
        if (parsed.ole) {
            return { status: 'output_limit_exceeded', verdict: 'output_limit_exceeded', passedCount: parsed.passedCount || 0, executedCount: parsed.executedCount || 0, totalCount, progressPct: 100, runtimeMs: Math.max(1, Date.now() - startMs), memoryKb: null, memoryMeasured: false, weightedScore: parsed.weightedScore || 0, runtimeVersion: spec?.version || null, testResults: parsed.testResults || [], error: 'Output limit exceeded (32 KB).' };
        }
        if (parsed.error) {
            return { status: 'runtime_error', verdict: 'runtime_error', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: Math.max(1, Date.now() - startMs), memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: parsed.error };
        }
        const passedCount = Number(parsed.passedCount || 0);
        const executedCount = Number(parsed.executedCount || totalCount);
        const verdict = passedCount === totalCount ? 'accepted' : (parsed.firstError ? 'runtime_error' : 'wrong_answer');
        const memVal = Number(parsed.memoryKb);
        return {
            status: verdict,
            verdict,
            passedCount,
            executedCount,
            totalCount,
            progressPct: 100,
            weightedScore: Number(parsed.weightedScore || 0),
            weightedTotal: Number(parsed.weightedTotal || 0),
            runtimeMs: Math.max(1, Date.now() - startMs),
            memoryKb: Number.isFinite(memVal) && memVal > 0 ? memVal : null,
            memoryMeasured: Number.isFinite(memVal) && memVal > 0,
            runtimeVersion: spec?.version || null,
            testResults: Array.isArray(parsed.testResults) ? parsed.testResults : [],
            customResult: parsed.customResult || null,
            stdout: parsed.stdout || '',
            error: parsed.firstError || null
        };
    } catch {
        return { status: 'internal_judge_error', verdict: 'internal_judge_error', passedCount: 0, executedCount: 0, totalCount, progressPct: 100, runtimeMs: Date.now() - startMs, memoryKb: null, memoryMeasured: false, weightedScore: 0, runtimeVersion: spec?.version || null, testResults: [], error: 'Malformed Python runner output.' };
    }
}

function runCompiledOrInterpretedCases({ workDir, runCmd, runArgs, testCases, customInput, timeout, spec, startMs, onProgress, onStage }) {
    if (typeof onStage === 'function') onStage('running');
    const totalCount = testCases.length;
    const testResults = [];
    let passedCount = 0;
    let executedCount = 0;
    let weightedScore = 0;
    let weightedTotal = 0;
    let maxMeasuredMemKb = 0;
    let hadRuntimeError = false;
    let firstError = null;

    for (let i = 0; i < totalCount; i += 1) {
        const tc = testCases[i];
        const isHidden = Boolean(tc.hidden ?? tc.is_hidden);
        const weight = Number(tc.weight || 1);
        weightedTotal += weight;
        const stdinPayload = JSON.stringify(tc.args ?? tc.input_data ?? []);
        const run = runMeasuredProcess(runCmd, runArgs, { cwd: workDir, input: `${stdinPayload}\n`, timeout });
        executedCount += 1;

        if (run.memoryKb && run.memoryKb > maxMeasuredMemKb) maxMeasuredMemKb = run.memoryKb;

        if (run.error) {
            const isTimeout = run.error.code === 'ETIMEDOUT';
            const isOle = run.error.code === 'ENOBUFS';
            const earlyVerdict = isTimeout ? 'time_limit_exceeded' : (isOle ? 'output_limit_exceeded' : 'runtime_error');
            return {
                status: earlyVerdict,
                verdict: earlyVerdict,
                passedCount,
                executedCount,
                totalCount,
                progressPct: Math.round((executedCount / Math.max(1, totalCount)) * 100),
                weightedScore,
                weightedTotal,
                runtimeMs: Math.max(1, Date.now() - startMs),
                memoryKb: maxMeasuredMemKb > 0 ? maxMeasuredMemKb : null,
                memoryMeasured: maxMeasuredMemKb > 0,
                runtimeVersion: spec.version,
                testResults,
                error: isTimeout ? 'Time limit exceeded' : (isOle ? 'Output limit exceeded' : String(run.error.message).slice(0, 240))
            };
        }

        if (run.signal || (run.status !== null && run.status !== 0)) {
            hadRuntimeError = true;
            const errMsg = run.signal === 'SIGKILL'
                ? 'Memory or resource limit exceeded'
                : String(run.stderr || `Exited with status ${run.status ?? run.signal}`).slice(0, 240);
            if (!firstError && !isHidden) firstError = errMsg;
            testResults.push({
                index: i + 1,
                testCaseId: tc.id || `tc-${i + 1}`,
                hidden: isHidden,
                passed: false,
                verdict: run.signal === 'SIGKILL' ? 'memory_limit_exceeded' : 'runtime_error',
                weight,
                ...(isHidden ? {} : { error: errMsg })
            });
            continue;
        }

        const actualRaw = String(run.stdout || '').trim();
        let actual = actualRaw;
        try { actual = JSON.parse(actualRaw); } catch { /* compare string */ }
        const expected = tc.expected !== undefined ? tc.expected : tc.expected_output;
        const passed = JSON.stringify(actual) === JSON.stringify(expected);
        if (passed) {
            passedCount += 1;
            weightedScore += weight;
        }
        testResults.push({
            index: i + 1,
            testCaseId: tc.id || `tc-${i + 1}`,
            hidden: isHidden,
            passed,
            verdict: passed ? 'accepted' : 'wrong_answer',
            weight,
            ...(isHidden ? {} : { input: tc.args ?? tc.input_data, expected, actual })
        });
        if (typeof onProgress === 'function' && (executedCount % 5 === 0 || executedCount === totalCount)) {
            onProgress({ executedCount, passedCount, totalCount });
        }
    }

    let customResult = null;
    if (typeof customInput === 'string' && customInput.trim()) {
        const cRun = runMeasuredProcess(runCmd, runArgs, { cwd: workDir, input: customInput, timeout });
        customResult = cRun.status === 0
            ? { ok: true, output: String(cRun.stdout || '').trim() }
            : { ok: false, error: String(cRun.stderr || 'Runtime failure').slice(0, 200) };
    }

    const finalVerdict = passedCount === totalCount
        ? 'accepted'
        : (hadRuntimeError ? 'runtime_error' : 'wrong_answer');

    return {
        status: finalVerdict,
        verdict: finalVerdict,
        passedCount,
        executedCount,
        totalCount,
        progressPct: 100,
        weightedScore,
        weightedTotal,
        runtimeMs: Math.max(1, Date.now() - startMs),
        memoryKb: maxMeasuredMemKb > 0 ? maxMeasuredMemKb : null,
        memoryMeasured: maxMeasuredMemKb > 0,
        runtimeVersion: spec.version,
        testResults,
        customResult,
        error: firstError
    };
}

function failCompile({ startMs, totalCount, spec, error }) {
    return {
        status: 'compilation_error',
        verdict: 'compilation_error',
        passedCount: 0,
        executedCount: 0,
        totalCount,
        progressPct: 100,
        runtimeMs: Math.max(1, Date.now() - startMs),
        memoryKb: null,
        memoryMeasured: false,
        weightedScore: 0,
        runtimeVersion: spec?.version || null,
        testResults: [],
        error: String(error || 'Compilation failed').slice(0, 400)
    };
}

function prepareToolchainCommand({ language, workDir, combinedCode, startMs, totalCount, spec }) {
    const extExe = process.platform === 'win32' ? '.exe' : '';
    const binPath = path.join(workDir, `solution${extExe}`);

    if (language === 'c' || language === 'cpp') {
        const isCpp = language === 'cpp';
        const src = path.join(workDir, isCpp ? 'Solution.cpp' : 'solution.c');
        fs.writeFileSync(src, combinedCode, 'utf8');
        const comp = spawnSync(isCpp ? 'g++' : 'gcc', ['-O2', isCpp ? '-std=c++20' : '-std=c17', '-Wall', src, '-o', binPath], {
            cwd: workDir, encoding: 'utf8', timeout: 10000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.error?.message }) };
        }
        return { runCmd: binPath, runArgs: [] };
    }

    if (language === 'java') {
        const src = path.join(workDir, 'Main.java');
        fs.writeFileSync(src, combinedCode, 'utf8');
        const comp = spawnSync('javac', ['-encoding', 'UTF-8', src], {
            cwd: workDir, encoding: 'utf8', timeout: 10000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.error?.message }) };
        }
        return { runCmd: 'java', runArgs: ['-Xmx128m', '-cp', workDir, 'Main'] };
    }

    if (language === 'go') {
        const src = path.join(workDir, 'main.go');
        fs.writeFileSync(src, combinedCode, 'utf8');
        const comp = spawnSync('go', ['build', '-o', binPath, src], {
            cwd: workDir, encoding: 'utf8', timeout: 15000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.error?.message }) };
        }
        return { runCmd: binPath, runArgs: [] };
    }

    if (language === 'rust') {
        const src = path.join(workDir, 'main.rs');
        fs.writeFileSync(src, combinedCode, 'utf8');
        const comp = spawnSync('rustc', ['-O', src, '-o', binPath], {
            cwd: workDir, encoding: 'utf8', timeout: 15000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.error?.message }) };
        }
        return { runCmd: binPath, runArgs: [] };
    }

    if (language === 'csharp') {
        const proj = `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>`;
        fs.writeFileSync(path.join(workDir, 'Solution.csproj'), proj, 'utf8');
        fs.writeFileSync(path.join(workDir, 'Program.cs'), combinedCode, 'utf8');
        const outDir = path.join(workDir, 'out');
        const comp = spawnSync('dotnet', ['build', '--nologo', '-c', 'Release', '-o', outDir], {
            cwd: workDir, encoding: 'utf8', timeout: 20000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.stdout || comp.error?.message }) };
        }
        return { runCmd: 'dotnet', runArgs: [path.join(outDir, 'Solution.dll')] };
    }

    if (language === 'kotlin') {
        const src = path.join(workDir, 'Main.kt');
        const jar = path.join(workDir, 'solution.jar');
        fs.writeFileSync(src, combinedCode, 'utf8');
        const comp = spawnSync('kotlinc', [src, '-include-runtime', '-d', jar], {
            cwd: workDir, encoding: 'utf8', timeout: 20000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.error?.message }) };
        }
        return { runCmd: 'java', runArgs: ['-Xmx128m', '-jar', jar] };
    }

    if (language === 'swift') {
        const src = path.join(workDir, 'main.swift');
        fs.writeFileSync(src, combinedCode, 'utf8');
        const comp = spawnSync('swiftc', ['-O', src, '-o', binPath], {
            cwd: workDir, encoding: 'utf8', timeout: 15000, windowsHide: true, env: minimalWorkerEnv()
        });
        if (comp.error || comp.status !== 0) {
            return { error: failCompile({ startMs, totalCount, spec, error: comp.stderr || comp.error?.message }) };
        }
        return { runCmd: binPath, runArgs: [] };
    }

    if (language === 'ruby') {
        const src = path.join(workDir, 'solution.rb');
        fs.writeFileSync(src, combinedCode, 'utf8');
        return { runCmd: 'ruby', runArgs: [src] };
    }
    if (language === 'php') {
        const src = path.join(workDir, 'solution.php');
        fs.writeFileSync(src, combinedCode, 'utf8');
        return { runCmd: 'php', runArgs: ['-f', src] };
    }
    if (language === 'r') {
        const src = path.join(workDir, 'solution.R');
        fs.writeFileSync(src, combinedCode, 'utf8');
        return { runCmd: 'Rscript', runArgs: ['--vanilla', src] };
    }
    if (language === 'bash') {
        const src = path.join(workDir, 'solution.sh');
        fs.writeFileSync(src, combinedCode, 'utf8');
        return { runCmd: 'bash', runArgs: ['--restricted', src] };
    }

    return { error: failCompile({ startMs, totalCount, spec, error: `Unsupported runtime "${language}".` }) };
}

function executeProcessRuntimeAdapter({ language, code, testCases = [], customInput = null, timeLimitMs = 1500, driverCode = {}, onStage = null, onProgress = null }) {
    const startMs = Date.now();
    const totalCount = testCases.length;
    const spec = getLanguageSpec(language);

    if (!spec || !spec.runtimeAvailable) {
        return {
            status: 'infrastructure_unavailable',
            verdict: 'infrastructure_unavailable',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: spec?.version || 'Unavailable',
            testResults: [],
            error: spec?.blockerReason || `Runtime toolchain for "${language}" is unavailable on this judge host.`
        };
    }

    const combinedCode = stitchDriverCode(language, code, driverCode);
    const workRoot = String(process.env.SKILLBRIDGE_JUDGE_WORKDIR || '').trim() || os.tmpdir();
    fs.mkdirSync(workRoot, { recursive: true });
    const workDir = fs.mkdtempSync(path.join(workRoot, 'sb-judge-'));
    try {
        if (spec.compileRequired && typeof onStage === 'function') onStage('compiling');
        const prepared = prepareToolchainCommand({ language, workDir, combinedCode, startMs, totalCount, spec });
        if (prepared.error) return prepared.error;

        const timeout = Math.max(1000, Math.min(10000, Number(timeLimitMs) || spec.defaultTimeLimitMs || 2000));
        return runCompiledOrInterpretedCases({
            workDir,
            runCmd: prepared.runCmd,
            runArgs: prepared.runArgs,
            testCases,
            customInput,
            timeout,
            spec,
            startMs,
            onProgress,
            onStage
        });
    } finally {
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore cleanup */ }
    }
}

async function dispatchToRemoteWorker(options) {
    const dispatchBase = String(process.env.SKILLBRIDGE_JUDGE_DISPATCH_URL || '').replace(/\/+$/, '');
    if (!dispatchBase) return null;
    const token = process.env.SKILLBRIDGE_JUDGE_DISPATCH_TOKEN || '';
    const timeoutMs = Math.max(4000, Math.min(20000, (Number(options.timeLimitMs) || 2000) + 5000));
    try {
        const res = await fetch(`${dispatchBase}/execute`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
                slug: options.slug,
                language: options.language,
                code: options.code,
                entryFunction: options.entryFunction,
                testCases: options.testCases,
                timeLimitMs: options.timeLimitMs,
                memoryLimitMb: options.memoryLimitMb,
                checkerMode: options.checkerMode,
                sqlSchema: options.sqlSchema,
                driverCode: options.driverCode,
                customInput: options.customInput
            }),
            signal: AbortSignal.timeout(timeoutMs)
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) {
            return {
                status: 'infrastructure_unavailable',
                verdict: 'infrastructure_unavailable',
                passedCount: 0,
                executedCount: 0,
                totalCount: (options.testCases || []).length,
                progressPct: 100,
                runtimeMs: 0,
                memoryKb: null,
                memoryMeasured: false,
                weightedScore: 0,
                runtimeVersion: 'Remote Worker Unavailable',
                testResults: [],
                error: data?.error || `Isolated worker dispatch returned HTTP ${res.status}`
            };
        }
        return data;
    } catch (err) {
        return {
            status: 'infrastructure_unavailable',
            verdict: 'infrastructure_unavailable',
            passedCount: 0,
            executedCount: 0,
            totalCount: (options.testCases || []).length,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: 'Remote Worker Unavailable',
            testResults: [],
            error: `Remote worker unreachable: ${err?.message || 'timeout'}`
        };
    }
}

export function executeCodeInSandbox({
    language = 'javascript',
    code = '',
    entryFunction = 'solution',
    testCases = [],
    timeLimitMs = 1500,
    memoryLimitMb = 64,
    checkerMode = 'exact',
    sqlSchema = '',
    driverCode = {},
    customInput = null,
    onStage = null,
    onProgress = null
}) {
    const lang = String(language || 'javascript').trim().toLowerCase();
    const spec = getLanguageSpec(lang);
    if (!spec) {
        return {
            status: 'runtime_error',
            verdict: 'runtime_error',
            passedCount: 0,
            executedCount: 0,
            totalCount: testCases.length,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            runtimeVersion: null,
            testResults: [],
            error: `Unsupported language "${lang}".`
        };
    }

    if (lang === 'javascript' || lang === 'typescript') {
        if (typeof onStage === 'function') onStage(lang === 'typescript' ? 'compiling' : 'running');
        return executeWorkerSubprocessSync({ language: lang, code, entryFunction, testCases, timeLimitMs, memoryLimitMb, checkerMode, customInput });
    }
    if (lang === 'python') {
        if (typeof onStage === 'function') onStage('running');
        return executePythonIsolated({ code, entryFunction, testCases, timeLimitMs, checkerMode, customInput, onProgress });
    }
    if (lang === 'sql') {
        if (typeof onStage === 'function') onStage('running');
        const res = executeSqlIsolated({ code, sqlSchema, testCases, timeLimitMs, checkerMode, customInput });
        return {
            ...res,
            executedCount: res.totalCount || 0,
            progressPct: 100,
            runtimeVersion: spec.version
        };
    }
    return executeProcessRuntimeAdapter({ language: lang, code, testCases, customInput, timeLimitMs, driverCode, onStage, onProgress });
}

export async function executeCodeInSandboxAsync(options = {}, queue = defaultExecutionQueue) {
    const lang = String(options.language || 'javascript').trim().toLowerCase();
    return queue.enqueue(async () => {
        if (typeof options.onStage === 'function') {
            const spec = getLanguageSpec(lang);
            options.onStage(spec?.compileRequired ? 'compiling' : 'running');
        }
        if (process.env.SKILLBRIDGE_JUDGE_DISPATCH_URL && process.env.SKILLBRIDGE_ISOLATED_CONTAINER !== 'true') {
            const remote = await dispatchToRemoteWorker(options);
            if (remote) return remote;
        }
        if (lang === 'javascript' || lang === 'typescript') {
            return executeWorkerSubprocessAsync({
                language: lang,
                code: options.code || '',
                entryFunction: options.entryFunction || 'solution',
                testCases: options.testCases || [],
                timeLimitMs: options.timeLimitMs,
                memoryLimitMb: options.memoryLimitMb,
                checkerMode: options.checkerMode,
                customInput: options.customInput,
                onProgress: options.onProgress
            });
        }
        return executeCodeInSandbox(options);
    }, { language: lang, slug: options.slug || null });
}
