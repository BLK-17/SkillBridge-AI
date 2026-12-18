import vm from 'node:vm';
import moduleApi from 'node:module';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MAX_OUTPUT_BYTES = 32768;
const FORBIDDEN_JS_PATTERNS = /\b(process|require|import|globalThis|Function|eval|child_process|fs|net|http|worker_threads)\b/;
const FORBIDDEN_STATIC_IMPORT = /(^|\n)\s*import\s+[\w*{'"`]/;

function canonicalSortJson(value) {
    if (Array.isArray(value)) return value.map(canonicalSortJson);
    if (value && typeof value === 'object') {
        const out = {};
        for (const key of Object.keys(value).sort()) out[key] = canonicalSortJson(value[key]);
        return out;
    }
    return value;
}

function compareOutputs(actual, expected, checkerMode = 'exact') {
    if (checkerMode === 'float_tolerance' && typeof actual === 'number' && typeof expected === 'number') {
        return { matched: Math.abs(actual - expected) <= 1e-6, presentationMismatch: false };
    }
    if (checkerMode === 'unordered' && Array.isArray(actual) && Array.isArray(expected)) {
        const aSorted = [...actual].map((item) => JSON.stringify(canonicalSortJson(item))).sort();
        const eSorted = [...expected].map((item) => JSON.stringify(canonicalSortJson(item))).sort();
        return { matched: JSON.stringify(aSorted) === JSON.stringify(eSorted), presentationMismatch: false };
    }
    if (JSON.stringify(actual) === JSON.stringify(expected)) {
        return { matched: true, presentationMismatch: false };
    }
    if (typeof actual === 'string' && typeof expected === 'string') {
        if (actual.replace(/\s+/g, ' ').trim() === expected.replace(/\s+/g, ' ').trim()) {
            return checkerMode === 'normalized_whitespace'
                ? { matched: true, presentationMismatch: false }
                : { matched: false, presentationMismatch: true };
        }
    }
    return { matched: false, presentationMismatch: false };
}

function transpileTypeScript(code) {
    try {
        const ts = require('typescript');
        const diagnostics = [];
        const transpiled = ts.transpileModule(code, {
            reportDiagnostics: true,
            compilerOptions: {
                target: ts.ScriptTarget.ES2022,
                module: ts.ModuleKind.None,
                strict: false,
                noEmitOnError: false
            }
        });
        if (Array.isArray(transpiled.diagnostics)) {
            for (const diag of transpiled.diagnostics) {
                if (diag.category === ts.DiagnosticCategory.Error) {
                    const pos = diag.file && typeof diag.start === 'number'
                        ? diag.file.getLineAndCharacterOfPosition(diag.start)
                        : null;
                    const loc = pos ? ` (line ${pos.line + 1}, col ${pos.character + 1})` : '';
                    diagnostics.push(`${ts.flattenDiagnosticMessageText(diag.messageText, ' ')}${loc}`);
                }
            }
        }
        if (diagnostics.length) {
            return { ok: false, error: diagnostics.slice(0, 3).join(' | ').slice(0, 300) };
        }
        return { ok: true, jsCode: transpiled.outputText };
    } catch (err) {
        if (typeof moduleApi.stripTypeScriptTypes === 'function') {
            try {
                return { ok: true, jsCode: moduleApi.stripTypeScriptTypes(code, { mode: 'transform' }) };
            } catch (stripErr) {
                return { ok: false, error: String(stripErr?.message || 'TypeScript syntax error').slice(0, 300) };
            }
        }
        return { ok: false, error: String(err?.message || 'TypeScript transpiler unavailable').slice(0, 300) };
    }
}

export function runJsOrTsInIsolatedVm({
    language = 'javascript',
    code = '',
    entryFunction = 'solution',
    testCases = [],
    timeLimitMs = 1500,
    memoryLimitMb = 64,
    checkerMode = 'exact',
    customInput = null,
    emitProgress = null
}) {
    const startMs = Date.now();
    const totalCount = testCases.length;

    if (typeof code !== 'string' || !code.trim() || code.length > 32000) {
        return {
            status: 'compilation_error',
            verdict: 'compilation_error',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: 0,
            weightedScore: 0,
            testResults: [],
            error: 'Code is empty or exceeds size limit (32 KB).'
        };
    }

    if (FORBIDDEN_JS_PATTERNS.test(code) || FORBIDDEN_STATIC_IMPORT.test(code)) {
        return {
            status: 'runtime_error',
            verdict: 'runtime_error',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: 0,
            memoryKb: 0,
            weightedScore: 0,
            testResults: [],
            error: 'Disallowed global, module import, or I/O reference in sandboxed code.'
        };
    }

    let executableCode = code;
    if (language === 'typescript') {
        const compiled = transpileTypeScript(code);
        if (!compiled.ok) {
            return {
                status: 'compilation_error',
                verdict: 'compilation_error',
                passedCount: 0,
                executedCount: 0,
                totalCount,
                progressPct: 100,
                runtimeMs: Math.max(1, Date.now() - startMs),
                memoryKb: Math.round(process.memoryUsage().heapUsed / 1024),
                weightedScore: 0,
                testResults: [],
                error: compiled.error
            };
        }
        executableCode = compiled.jsCode;
    }

    let capturedOutputBytes = 0;
    const stdoutLines = [];
    const safeLog = (...parts) => {
        const text = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
        capturedOutputBytes += Buffer.byteLength(text, 'utf8') + 1;
        if (capturedOutputBytes > MAX_OUTPUT_BYTES) throw new Error('OUTPUT_LIMIT_EXCEEDED');
        if (stdoutLines.length < 40) stdoutLines.push(text.slice(0, 240));
    };

    const sandbox = Object.create(null);
    Object.assign(sandbox, {
        Math, JSON, Array, Object, Map, Set, Number, String, Boolean, Infinity, NaN,
        console: { log: safeLog, warn: safeLog, error: safeLog }
    });

    const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
    const timeout = Math.max(200, Math.min(8000, Number(timeLimitMs) || 1500));
    const heapBefore = process.memoryUsage().heapUsed;
    let peakDeltaBytes = 0;

    // Resolve top-level function OR Solution class instance method cleanly.
    const bootstrapSnippet = `
${executableCode}
;globalThis.__sb_entry = typeof ${entryFunction} === 'function'
  ? ${entryFunction}
  : (typeof Solution === 'function' && typeof new Solution().${entryFunction} === 'function'
      ? (...a) => new Solution().${entryFunction}(...a)
      : null);
`;

    try {
        vm.runInContext(bootstrapSnippet, context, { timeout });
    } catch (err) {
        const msg = String(err?.message || 'Syntax error');
        const isTimeout = /timed out/i.test(msg);
        const isSyntax = err instanceof SyntaxError || /SyntaxError/i.test(err?.name || '') || /Unexpected token/i.test(msg);
        const verdict = isTimeout ? 'time_limit_exceeded' : (isSyntax ? 'compilation_error' : 'runtime_error');
        return {
            status: verdict,
            verdict,
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: Math.max(1, Date.now() - startMs),
            memoryKb: Math.max(1, Math.round(process.memoryUsage().heapUsed / 1024)),
            weightedScore: 0,
            testResults: [],
            error: msg.slice(0, 300)
        };
    }

    if (!context.__sb_entry) {
        return {
            status: 'compilation_error',
            verdict: 'compilation_error',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            runtimeMs: Math.max(1, Date.now() - startMs),
            memoryKb: Math.max(1, Math.round(process.memoryUsage().heapUsed / 1024)),
            weightedScore: 0,
            testResults: [],
            error: `Expected function or Solution.${entryFunction}() to be defined.`
        };
    }

    let customResult = null;
    if (typeof customInput === 'string' && customInput.trim()) {
        try {
            const parsedCustom = JSON.parse(customInput);
            const args = Array.isArray(parsedCustom) ? parsedCustom : [parsedCustom];
            const customJson = vm.runInContext(
                `JSON.stringify(__sb_entry(...JSON.parse(${JSON.stringify(JSON.stringify(args))})))`,
                context,
                { timeout }
            );
            customResult = {
                ok: true,
                output: customJson !== undefined ? JSON.parse(customJson) : null,
                stdout: stdoutLines.join('\n')
            };
        } catch (err) {
            customResult = { ok: false, error: String(err?.message || 'Custom input execution failed').slice(0, 240) };
        }
    }

    const testResults = [];
    let passedCount = 0;
    let executedCount = 0;
    let weightedScore = 0;
    let weightedTotal = 0;
    let hadRuntimeError = false;
    let hadPresentationError = false;
    let firstError = null;
    const memLimitBytes = Math.max(16, Number(memoryLimitMb) || 64) * 1024 * 1024;
    const batchStride = Math.max(1, Math.min(10, Math.floor(totalCount / 4) || 1));

    for (let idx = 0; idx < totalCount; idx += 1) {
        const tc = testCases[idx];
        const isHidden = Boolean(tc.hidden ?? tc.is_hidden);
        const weight = Number(tc.weight || 1);
        weightedTotal += weight;

        try {
            const argsJson = JSON.stringify(tc.args ?? tc.input_data ?? []);
            const actualJson = vm.runInContext(
                `JSON.stringify(__sb_entry(...JSON.parse(${JSON.stringify(argsJson)})))`,
                context,
                { timeout }
            );
            const memDelta = Math.max(0, process.memoryUsage().heapUsed - heapBefore);
            if (memDelta > peakDeltaBytes) peakDeltaBytes = memDelta;
            if (memDelta > memLimitBytes) throw new Error('MEMORY_LIMIT_EXCEEDED');

            const actual = actualJson !== undefined ? JSON.parse(actualJson) : null;
            const expected = tc.expected !== undefined ? tc.expected : tc.expected_output;
            const cmp = compareOutputs(actual, expected, checkerMode);
            executedCount += 1;
            if (cmp.matched) {
                passedCount += 1;
                weightedScore += weight;
            } else if (cmp.presentationMismatch) {
                hadPresentationError = true;
            }

            const verdict = cmp.matched ? 'accepted' : (cmp.presentationMismatch ? 'presentation_error' : 'wrong_answer');
            testResults.push({
                index: idx + 1,
                testCaseId: tc.id || `tc-${idx + 1}`,
                hidden: isHidden,
                passed: cmp.matched,
                verdict,
                weight,
                ...(isHidden ? {} : { input: tc.args ?? tc.input_data, expected, actual })
            });
        } catch (err) {
            const msg = String(err?.message || 'Runtime failure');
            const isTimeout = /timed out/i.test(msg);
            const isOle = msg === 'OUTPUT_LIMIT_EXCEEDED';
            const isMle = msg === 'MEMORY_LIMIT_EXCEEDED' || /heap out of memory/i.test(msg);
            const caseVerdict = isTimeout
                ? 'time_limit_exceeded'
                : (isOle ? 'output_limit_exceeded' : (isMle ? 'memory_limit_exceeded' : 'runtime_error'));

            executedCount += 1;
            if (!firstError && !isHidden) firstError = msg.slice(0, 200);
            hadRuntimeError = true;
            testResults.push({
                index: idx + 1,
                testCaseId: tc.id || `tc-${idx + 1}`,
                hidden: isHidden,
                passed: false,
                verdict: caseVerdict,
                weight,
                ...(isHidden ? {} : { error: msg.slice(0, 200) })
            });

            if (isTimeout || isOle || isMle) {
                if (typeof emitProgress === 'function') {
                    emitProgress({ executedCount, passedCount, totalCount });
                }
                return {
                    status: caseVerdict,
                    verdict: caseVerdict,
                    passedCount,
                    executedCount,
                    totalCount,
                    progressPct: Math.round((executedCount / Math.max(1, totalCount)) * 100),
                    weightedScore,
                    weightedTotal,
                    runtimeMs: Math.max(1, Date.now() - startMs),
                    memoryKb: Math.max(1, Math.round((process.memoryUsage().rss) / 1024)),
                    testResults,
                    customResult,
                    error: isOle ? 'Output limit exceeded (32 KB).' : (isMle ? 'Memory limit exceeded.' : 'Time limit exceeded.')
                };
            }
        }

        if (typeof emitProgress === 'function' && (executedCount % batchStride === 0 || executedCount === totalCount)) {
            emitProgress({ executedCount, passedCount, totalCount });
        }
    }

    const finalVerdict = passedCount === totalCount
        ? 'accepted'
        : (hadRuntimeError ? 'runtime_error' : (hadPresentationError ? 'presentation_error' : 'wrong_answer'));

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
        memoryKb: Math.max(1, Math.round(Math.max(peakDeltaBytes, process.memoryUsage().rss / 16) / 1024)),
        testResults,
        customResult,
        stdout: stdoutLines.join('\n'),
        error: firstError
    };
}

if (process.argv[1] && process.argv[1].endsWith('judgeWorker.js')) {
    let raw = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { raw += chunk; });
    process.stdin.on('end', () => {
        try {
            const payload = JSON.parse(raw || '{}');
            const out = runJsOrTsInIsolatedVm({
                ...payload,
                emitProgress: (prog) => {
                    process.stderr.write(`__SB_PROGRESS__:${JSON.stringify(prog)}\n`);
                }
            });
            process.stdout.write(JSON.stringify(out));
            process.exit(0);
        } catch (err) {
            process.stdout.write(JSON.stringify({
                status: 'internal_judge_error',
                verdict: 'internal_judge_error',
                passedCount: 0,
                executedCount: 0,
                totalCount: 0,
                progressPct: 100,
                runtimeMs: 0,
                memoryKb: 0,
                testResults: [],
                error: String(err?.message || 'Judge worker failure').slice(0, 200)
            }));
            process.exit(0);
        }
    });
}
