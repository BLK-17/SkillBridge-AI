import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import moduleApi, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const CORE_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql'];
export const EXTENDED_LANGUAGES = ['csharp', 'go', 'rust', 'kotlin', 'ruby', 'php', 'swift', 'r', 'bash'];
export const SUPPORTED_LANGUAGES = [...CORE_LANGUAGES, ...EXTENDED_LANGUAGES];

// Explicit registry declaring which runtimes have real functional adapters implemented in codeExecutor.js.
export const IMPLEMENTED_ADAPTERS = new Set([
    'python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql',
    'csharp', 'go', 'rust', 'kotlin', 'ruby', 'php', 'swift', 'r', 'bash'
]);

export const LANGUAGE_SPECS = {
    python: {
        id: 'python',
        label: 'Python 3',
        tier: 'core',
        extensions: ['.py'],
        runtimeLabel: 'CPython 3 (-I Isolated)',
        compileRequired: false,
        defaultTimeLimitMs: 2500,
        defaultMemoryLimitMb: 128,
        editorMode: 'python'
    },
    c: {
        id: 'c',
        label: 'C',
        tier: 'core',
        extensions: ['.c'],
        runtimeLabel: 'GCC C17 (gcc -O2 -std=c17)',
        compileRequired: true,
        compiler: 'gcc',
        defaultTimeLimitMs: 1500,
        defaultMemoryLimitMb: 128,
        editorMode: 'c'
    },
    cpp: {
        id: 'cpp',
        label: 'C++',
        tier: 'core',
        extensions: ['.cpp', '.cc'],
        runtimeLabel: 'G++ C++20 (g++ -O2 -std=c++20)',
        compileRequired: true,
        compiler: 'g++',
        defaultTimeLimitMs: 1500,
        defaultMemoryLimitMb: 128,
        editorMode: 'cpp'
    },
    java: {
        id: 'java',
        label: 'Java',
        tier: 'core',
        extensions: ['.java'],
        runtimeLabel: 'OpenJDK (javac + java -Xmx128m)',
        compileRequired: true,
        compiler: 'javac',
        defaultTimeLimitMs: 2500,
        defaultMemoryLimitMb: 128,
        editorMode: 'java'
    },
    javascript: {
        id: 'javascript',
        label: 'JavaScript',
        tier: 'core',
        extensions: ['.js', '.mjs'],
        runtimeLabel: 'Node.js Isolated Worker',
        compileRequired: false,
        defaultTimeLimitMs: 1500,
        defaultMemoryLimitMb: 64,
        editorMode: 'javascript'
    },
    typescript: {
        id: 'typescript',
        label: 'TypeScript',
        tier: 'core',
        extensions: ['.ts'],
        runtimeLabel: 'TypeScript Compiler + Node.js Worker',
        compileRequired: true,
        defaultTimeLimitMs: 1800,
        defaultMemoryLimitMb: 64,
        editorMode: 'typescript'
    },
    sql: {
        id: 'sql',
        label: 'SQL',
        tier: 'core',
        extensions: ['.sql'],
        runtimeLabel: 'Isolated Disposable SQLite (:memory:)',
        compileRequired: false,
        defaultTimeLimitMs: 2000,
        defaultMemoryLimitMb: 64,
        editorMode: 'sql'
    },
    csharp: { id: 'csharp', label: 'C#', tier: 'extended', extensions: ['.cs'], compiler: 'dotnet', compileRequired: true, defaultTimeLimitMs: 3000, defaultMemoryLimitMb: 128, editorMode: 'csharp' },
    go: { id: 'go', label: 'Go', tier: 'extended', extensions: ['.go'], compiler: 'go', compileRequired: true, defaultTimeLimitMs: 2500, defaultMemoryLimitMb: 128, editorMode: 'go' },
    rust: { id: 'rust', label: 'Rust', tier: 'extended', extensions: ['.rs'], compiler: 'rustc', compileRequired: true, defaultTimeLimitMs: 3000, defaultMemoryLimitMb: 128, editorMode: 'rust' },
    kotlin: { id: 'kotlin', label: 'Kotlin', tier: 'extended', extensions: ['.kt'], compiler: 'kotlinc', compileRequired: true, defaultTimeLimitMs: 3500, defaultMemoryLimitMb: 128, editorMode: 'kotlin' },
    ruby: { id: 'ruby', label: 'Ruby', tier: 'extended', extensions: ['.rb'], compiler: 'ruby', compileRequired: false, defaultTimeLimitMs: 2000, defaultMemoryLimitMb: 64, editorMode: 'ruby' },
    php: { id: 'php', label: 'PHP', tier: 'extended', extensions: ['.php'], compiler: 'php', compileRequired: false, defaultTimeLimitMs: 2000, defaultMemoryLimitMb: 64, editorMode: 'php' },
    swift: { id: 'swift', label: 'Swift', tier: 'extended', extensions: ['.swift'], compiler: 'swiftc', compileRequired: true, defaultTimeLimitMs: 3000, defaultMemoryLimitMb: 128, editorMode: 'swift' },
    r: { id: 'r', label: 'R', tier: 'extended', extensions: ['.R'], compiler: 'Rscript', compileRequired: false, defaultTimeLimitMs: 2500, defaultMemoryLimitMb: 128, editorMode: 'r' },
    bash: { id: 'bash', label: 'Bash', tier: 'extended', extensions: ['.sh'], compiler: 'bash', compileRequired: false, defaultTimeLimitMs: 1500, defaultMemoryLimitMb: 64, editorMode: 'shell' }
};

let capabilityCache = null;

export function probeBinary(exe, args = ['--version']) {
    try {
        const res = spawnSync(exe, args, { encoding: 'utf8', timeout: 2500, windowsHide: true });
        if (res.error || res.status !== 0) {
            return { available: false, version: null };
        }
        const firstLine = `${res.stdout || ''}\n${res.stderr || ''}`.trim().split(/\r?\n/)[0] || '';
        return { available: true, version: firstLine.slice(0, 120) || exe };
    } catch {
        return { available: false, version: null };
    }
}

export function resolvePythonInvocation() {
    if (process.platform === 'win32') {
        if (probeBinary('py', ['-3', '--version']).available) {
            return { exe: 'py', baseArgs: ['-3', '-I'] };
        }
        if (probeBinary('python', ['--version']).available) {
            return { exe: 'python', baseArgs: ['-I'] };
        }
        return null;
    }
    if (probeBinary('python3', ['--version']).available) {
        return { exe: 'python3', baseArgs: ['-I'] };
    }
    if (probeBinary('python', ['--version']).available) {
        return { exe: 'python', baseArgs: ['-I'] };
    }
    return null;
}

function resolveTypeScriptInfo() {
    try {
        const pkgPath = require.resolve('typescript/package.json');
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const tsMod = require('typescript');
        if (typeof tsMod?.transpileModule === 'function') {
            return { available: true, mode: 'typescript_compiler', version: `TypeScript ${pkg.version} / Node ${process.version}` };
        }
    } catch { /* fall through to check node native type-stripping */ }

    if (typeof moduleApi.stripTypeScriptTypes === 'function') {
        try {
            moduleApi.stripTypeScriptTypes('const x: number = 1;', { mode: 'transform' });
            return { available: true, mode: 'node_strip_types', version: `Node ${process.version} stripTypeScriptTypes` };
        } catch { /* strip failed */ }
    }
    return { available: false, mode: null, version: 'Unavailable' };
}

export function clearLanguageCapabilitiesCache() {
    capabilityCache = null;
}

export function getLanguageCapabilities(forceRefresh = false) {
    if (capabilityCache && !forceRefresh) {
        return capabilityCache;
    }

    const insideContainerWorker = process.env.SKILLBRIDGE_ISOLATED_CONTAINER === 'true';
    const remoteDispatchConfigured = Boolean(process.env.SKILLBRIDGE_JUDGE_DISPATCH_URL);
    const pyInv = resolvePythonInvocation();
    const pyVersion = pyInv ? probeBinary(pyInv.exe, [...pyInv.baseArgs.slice(0, pyInv.baseArgs.length - 1), '--version']).version : null;
    const sqliteCheck = pyInv
        ? spawnSync(pyInv.exe, [...pyInv.baseArgs, '-c', 'import sqlite3; print(sqlite3.sqlite_version)'], { encoding: 'utf8', timeout: 2500, windowsHide: true })
        : null;
    const sqliteAvailable = Boolean(sqliteCheck && !sqliteCheck.error && sqliteCheck.status === 0);
    const pgSandboxConfigured = Boolean(process.env.SKILLBRIDGE_SQL_PG_SANDBOX_URL);
    const tsInfo = resolveTypeScriptInfo();
    const gccInfo = probeBinary('gcc', ['--version']);
    const gppInfo = probeBinary('g++', ['--version']);
    const javacInfo = probeBinary('javac', ['-version']);
    const javaInfo = probeBinary('java', ['-version']);
    const javaReady = javacInfo.available && javaInfo.available;

    const capabilities = [
        {
            ...LANGUAGE_SPECS.python,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('python'),
            runtimeAvailable: Boolean(pyInv) && IMPLEMENTED_ADAPTERS.has('python'),
            version: pyVersion || 'Unavailable',
            isolationBoundary: insideContainerWorker ? 'container_isolated' : 'subprocess_isolated_limited',
            executionMode: pyInv ? (insideContainerWorker ? 'isolated_container_worker' : 'isolated_subprocess') : 'blocked',
            blockerReason: pyInv ? null : 'Python 3 runtime unavailable on worker host.'
        },
        {
            ...LANGUAGE_SPECS.c,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('c'),
            runtimeAvailable: gccInfo.available && IMPLEMENTED_ADAPTERS.has('c'),
            version: gccInfo.version || 'Unavailable',
            isolationBoundary: insideContainerWorker ? 'container_isolated' : 'subprocess_isolated_limited',
            executionMode: gccInfo.available ? 'isolated_temp_binary' : 'blocked',
            blockerReason: gccInfo.available ? null : 'C compiler (gcc) is not installed on this worker host.'
        },
        {
            ...LANGUAGE_SPECS.cpp,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('cpp'),
            runtimeAvailable: gppInfo.available && IMPLEMENTED_ADAPTERS.has('cpp'),
            version: gppInfo.version || 'Unavailable',
            isolationBoundary: insideContainerWorker ? 'container_isolated' : 'subprocess_isolated_limited',
            executionMode: gppInfo.available ? 'isolated_temp_binary' : 'blocked',
            blockerReason: gppInfo.available ? null : 'C++ compiler (g++) is not installed on this worker host.'
        },
        {
            ...LANGUAGE_SPECS.java,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('java'),
            runtimeAvailable: javaReady && IMPLEMENTED_ADAPTERS.has('java'),
            version: javaReady ? (javacInfo.version || javaInfo.version) : 'Unavailable',
            isolationBoundary: insideContainerWorker ? 'container_isolated' : 'subprocess_isolated_limited',
            executionMode: javaReady ? 'isolated_jvm_tempdir' : 'blocked',
            blockerReason: javaReady ? null : 'Java JDK (javac/java) is not installed on this worker host.'
        },
        {
            ...LANGUAGE_SPECS.javascript,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('javascript'),
            runtimeAvailable: IMPLEMENTED_ADAPTERS.has('javascript'),
            version: `Node.js ${process.version}`,
            isolationBoundary: insideContainerWorker ? 'container_isolated' : 'subprocess_vm_limited',
            executionMode: 'isolated_worker_vm',
            blockerReason: null
        },
        {
            ...LANGUAGE_SPECS.typescript,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('typescript'),
            runtimeAvailable: tsInfo.available && IMPLEMENTED_ADAPTERS.has('typescript'),
            version: tsInfo.version,
            isolationBoundary: insideContainerWorker ? 'container_isolated' : 'subprocess_vm_limited',
            executionMode: tsInfo.available ? 'isolated_worker_vm' : 'blocked',
            blockerReason: tsInfo.available ? null : 'TypeScript compiler / type-stripping runtime unavailable.'
        },
        {
            ...LANGUAGE_SPECS.sql,
            adapterImplemented: IMPLEMENTED_ADAPTERS.has('sql'),
            runtimeAvailable: sqliteAvailable && IMPLEMENTED_ADAPTERS.has('sql'),
            version: sqliteAvailable
                ? `SQLite ${String(sqliteCheck.stdout || '').trim()}${pgSandboxConfigured ? ' + Isolated PostgreSQL Sandbox' : ''}`
                : 'Unavailable',
            isolationBoundary: 'disposable_memory_db',
            executionMode: sqliteAvailable ? 'disposable_memory_sqlite' : 'blocked',
            blockerReason: sqliteAvailable ? null : 'Isolated SQL sandbox runtime unavailable.'
        }
    ];

    const extendedProbes = [
        ['csharp', 'dotnet', ['--version']],
        ['go', 'go', ['version']],
        ['rust', 'rustc', ['--version']],
        ['kotlin', 'kotlinc', ['-version']],
        ['ruby', 'ruby', ['--version']],
        ['php', 'php', ['--version']],
        ['swift', 'swiftc', ['--version']],
        ['r', 'Rscript', ['--version']],
        ['bash', 'bash', ['--version']]
    ];

    for (const [id, exe, args] of extendedProbes) {
        const hasAdapter = IMPLEMENTED_ADAPTERS.has(id);
        // On Windows hosts, System32/bash.exe is the WSL launcher rather than an isolated POSIX runtime.
        if (id === 'bash' && (process.platform === 'win32' || !insideContainerWorker)) {
            capabilities.push({
                ...LANGUAGE_SPECS[id],
                adapterImplemented: hasAdapter,
                runtimeAvailable: false,
                version: process.platform === 'win32' ? 'Unavailable' : 'Container-only',
                isolationBoundary: 'container_required',
                executionMode: 'blocked',
                blockerReason: 'Bash execution is permitted strictly inside isolated Linux judge containers.'
            });
            continue;
        }

        const info = probeBinary(exe, args);
        const isolatedReady = insideContainerWorker || remoteDispatchConfigured;
        const operational = Boolean(hasAdapter && info.available && isolatedReady);
        capabilities.push({
            ...LANGUAGE_SPECS[id],
            adapterImplemented: hasAdapter,
            runtimeAvailable: operational,
            version: info.available ? info.version : 'Unavailable',
            isolationBoundary: isolatedReady ? 'container_isolated' : 'container_required',
            executionMode: operational ? 'isolated_container_worker' : 'blocked',
            blockerReason: !hasAdapter
                ? `${LANGUAGE_SPECS[id].label} adapter not implemented.`
                : (!info.available
                    ? `${LANGUAGE_SPECS[id].label} toolchain (${exe}) is not installed on this worker host.`
                    : (!isolatedReady
                        ? `${LANGUAGE_SPECS[id].label} execution is disabled outside isolated worker containers.`
                        : null))
        });
    }

    capabilityCache = capabilities;
    return capabilities;
}

export function getLanguageSpec(language) {
    const id = String(language || '').trim().toLowerCase();
    return getLanguageCapabilities().find((item) => item.id === id) || null;
}
