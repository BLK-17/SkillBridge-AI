import { spawnSync } from 'node:child_process';
import { resolvePythonInvocation } from './languageRegistry.js';

const FORBIDDEN_SQL_RE = /\b(attach|detach|pragma|vacuum|load_extension|sqlite_master|sqlite_schema|sqlite_temp_master|insert|update|delete|replace|drop|alter|create|truncate|grant|revoke)\b/i;

export function validateStudentSqlQuery(sql) {
    const raw = String(sql || '').trim();
    if (!raw || raw.length > 16000) {
        return { valid: false, error: 'SQL query is empty or exceeds size limit (16 KB).' };
    }

    const stripped = raw.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const trimmed = stripped.replace(/;+\s*$/, '').trim();
    if (!trimmed) {
        return { valid: false, error: 'SQL query cannot be blank.' };
    }
    if (trimmed.includes(';')) {
        return { valid: false, error: 'Only a single SELECT/WITH query statement is permitted.' };
    }
    if (!/^(select|with)\b/i.test(trimmed)) {
        return { valid: false, error: 'Only read-only SELECT or WITH queries are permitted in the coding sandbox.' };
    }
    if (FORBIDDEN_SQL_RE.test(trimmed)) {
        return { valid: false, error: 'Disallowed SQL keyword or DDL/DML operation in read-only assessment sandbox.' };
    }
    return { valid: true, normalizedSql: trimmed };
}

export function executeSqlIsolated({
    code,
    sqlSchema = '',
    testCases = [],
    timeLimitMs = 2000,
    checkerMode = 'exact',
    customInput = null
}) {
    const startMs = Date.now();
    const validation = validateStudentSqlQuery(code);
    if (!validation.valid) {
        return {
            status: 'runtime_error',
            verdict: 'runtime_error',
            passedCount: 0,
            totalCount: testCases.length,
            publicPassed: 0,
            publicTotal: testCases.filter((t) => !t.hidden).length,
            hiddenPassed: 0,
            hiddenTotal: testCases.filter((t) => t.hidden).length,
            runtimeMs: 0,
            memoryKb: 0,
            weightedScore: 0,
            testResults: [],
            error: validation.error
        };
    }

    const pyInv = resolvePythonInvocation();
    if (!pyInv) {
        return {
            status: 'infrastructure_unavailable',
            verdict: 'infrastructure_unavailable',
            passedCount: 0,
            totalCount: testCases.length,
            publicPassed: 0,
            publicTotal: testCases.filter((t) => !t.hidden).length,
            hiddenPassed: 0,
            hiddenTotal: testCases.filter((t) => t.hidden).length,
            runtimeMs: 0,
            memoryKb: 0,
            weightedScore: 0,
            testResults: [],
            error: 'Isolated SQL sandbox runtime unavailable on host.'
        };
    }

    const casesPayload = testCases.map((tc, idx) => ({
        index: idx + 1,
        id: tc.id || `tc-${idx + 1}`,
        hidden: Boolean(tc.hidden ?? tc.is_hidden),
        category: tc.category || (tc.hidden ? 'hidden' : 'sample'),
        weight: Number(tc.weight || 1),
        setup: tc.sqlSetup || tc.sql_setup || (typeof tc.args?.[0] === 'string' ? tc.args[0] : ''),
        expected: tc.expected ?? tc.expected_output ?? []
    }));

    const pyScript = [
        'import json, sqlite3, sys, tracemalloc',
        'tracemalloc.start()',
        'payload = json.loads(sys.stdin.read())',
        'schema = payload.get("schema", "")',
        'query_sql = payload.get("query", "")',
        'checker = payload.get("checkerMode", "exact")',
        'cases = payload.get("cases", [])',
        'custom_setup = payload.get("customInput")',
        'def norm_rows(rows):',
        '    return [list(r) for r in rows]',
        'results = []',
        'passed = 0',
        'pub_passed = 0',
        'pub_total = 0',
        'hid_passed = 0',
        'hid_total = 0',
        'weighted_earned = 0',
        'weighted_total = 0',
        'first_err = None',
        'for tc in cases:',
        '    hidden = bool(tc.get("hidden"))',
        '    weight = int(tc.get("weight") or 1)',
        '    weighted_total += weight',
        '    if hidden: hid_total += 1',
        '    else: pub_total += 1',
        '    conn = sqlite3.connect(":memory:")',
        '    try:',
        '        if schema: conn.executescript(schema)',
        '        if tc.get("setup"): conn.executescript(tc["setup"])',
        '        cur = conn.execute(query_sql)',
        '        cols = [d[0] for d in (cur.description or [])]',
        '        rows = norm_rows(cur.fetchall())',
        '        exp = tc.get("expected", [])',
        '        if checker == "unordered":',
        '            ok = sorted([json.dumps(r) for r in rows]) == sorted([json.dumps(r) for r in exp])',
        '        else:',
        '            ok = rows == exp',
        '        if ok:',
        '            passed += 1',
        '            weighted_earned += weight',
        '            if hidden: hid_passed += 1',
        '            else: pub_passed += 1',
        '        entry = {"index": tc["index"], "testCaseId": tc["id"], "hidden": hidden, "category": tc.get("category", "edge"), "passed": ok, "verdict": "accepted" if ok else "wrong_answer", "weight": weight}',
        '        if not hidden:',
        '            entry["columns"] = cols',
        '            entry["expected"] = exp',
        '            entry["actual"] = rows',
        '        results.append(entry)',
        '    except Exception as ex:',
        '        msg = str(ex)[:200]',
        '        if first_err is None and not hidden: first_err = msg',
        '        entry = {"index": tc["index"], "testCaseId": tc["id"], "hidden": hidden, "category": tc.get("category", "edge"), "passed": False, "verdict": "runtime_error", "weight": weight}',
        '        if not hidden:',
        '            entry["error"] = msg',
        '        results.append(entry)',
        '    finally:',
        '        conn.close()',
        'custom_res = None',
        'if isinstance(custom_setup, str) and custom_setup.strip():',
        '    conn = sqlite3.connect(":memory:")',
        '    try:',
        '        if schema: conn.executescript(schema)',
        '        conn.executescript(custom_setup)',
        '        cur = conn.execute(query_sql)',
        '        custom_res = {"ok": True, "columns": [d[0] for d in (cur.description or [])], "rows": norm_rows(cur.fetchall())[:50]}',
        '    except Exception as ex:',
        '        custom_res = {"ok": False, "error": str(ex)[:200]}',
        '    finally:',
        '        conn.close()',
        '_, peak = tracemalloc.get_traced_memory()',
        'tracemalloc.stop()',
        'print(json.dumps({"passedCount": passed, "totalCount": len(cases), "publicPassed": pub_passed, "publicTotal": pub_total, "hiddenPassed": hid_passed, "hiddenTotal": hid_total, "weightedScore": weighted_earned, "weightedTotal": weighted_total, "memoryKb": max(1, int(peak / 1024)), "testResults": results, "customResult": custom_res, "firstError": first_err}))'
    ].join('\n');

    const run = spawnSync(pyInv.exe, [...pyInv.baseArgs, '-c', pyScript], {
        input: JSON.stringify({
            schema: sqlSchema || '',
            query: validation.normalizedSql,
            checkerMode,
            cases: casesPayload,
            customInput
        }),
        encoding: 'utf8',
        timeout: Math.max(1000, Math.min(8000, Number(timeLimitMs) || 2000)),
        maxBuffer: 256 * 1024,
        windowsHide: true,
        env: { PATH: process.env.PATH || '' }
    });

    if (run.error) {
        const isTimeout = run.error.code === 'ETIMEDOUT';
        return {
            status: isTimeout ? 'time_limit_exceeded' : 'runtime_error',
            verdict: isTimeout ? 'time_limit_exceeded' : 'runtime_error',
            passedCount: 0,
            totalCount: testCases.length,
            publicPassed: 0,
            publicTotal: testCases.filter((t) => !t.hidden).length,
            hiddenPassed: 0,
            hiddenTotal: testCases.filter((t) => t.hidden).length,
            runtimeMs: Date.now() - startMs,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            testResults: [],
            error: isTimeout ? 'SQL execution timed out.' : String(run.error.message).slice(0, 200)
        };
    }

    if (run.status !== 0) {
        return {
            status: 'runtime_error',
            verdict: 'runtime_error',
            passedCount: 0,
            totalCount: testCases.length,
            publicPassed: 0,
            publicTotal: testCases.filter((t) => !t.hidden).length,
            hiddenPassed: 0,
            hiddenTotal: testCases.filter((t) => t.hidden).length,
            runtimeMs: Date.now() - startMs,
            memoryKb: null,
            memoryMeasured: false,
            weightedScore: 0,
            testResults: [],
            error: String(run.stderr || 'SQL execution failed').slice(0, 300)
        };
    }

    const parsed = JSON.parse(String(run.stdout || '{}').trim().split(/\r?\n/).pop() || '{}');
    const verdict = parsed.passedCount === parsed.totalCount
        ? 'accepted'
        : (parsed.firstError ? 'runtime_error' : 'wrong_answer');

    const measuredMem = Number(parsed.memoryKb);
    return {
        status: verdict,
        verdict,
        passedCount: parsed.passedCount || 0,
        totalCount: parsed.totalCount || testCases.length,
        publicPassed: parsed.publicPassed || 0,
        publicTotal: parsed.publicTotal || 0,
        hiddenPassed: parsed.hiddenPassed || 0,
        hiddenTotal: parsed.hiddenTotal || 0,
        weightedScore: parsed.weightedScore || 0,
        weightedTotal: parsed.weightedTotal || 0,
        runtimeMs: Math.max(1, Date.now() - startMs),
        memoryKb: Number.isFinite(measuredMem) && measuredMem > 0 ? measuredMem : null,
        memoryMeasured: Number.isFinite(measuredMem) && measuredMem > 0,
        testResults: Array.isArray(parsed.testResults) ? parsed.testResults : [],
        customResult: parsed.customResult || null,
        error: parsed.firstError || null
    };
}
