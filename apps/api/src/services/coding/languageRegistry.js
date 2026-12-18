import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const CORE_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql'];
export const EXTENDED_LANGUAGES = ['csharp', 'go', 'rust', 'kotlin', 'ruby', 'php', 'swift', 'r', 'bash'];
export const SUPPORTED_LANGUAGES = [...CORE_LANGUAGES, ...EXTENDED_LANGUAGES];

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
    csharp: { id: 'csharp', label: 'C#', tier: 'extended', extensions: ['.cs'], compiler: 'dotnet', compileRequired: true, defaultTimeLimitMs: 2500, defaultMemoryLimitMb: 128, editorMode: 'csharp' },
    go: { id: 'go', label: 'Go', tier: 'extended', extensions: ['.go'], compiler: 'go', compileRequired: true, defaultTimeLimitMs: 2000, defaultMemoryLimitMb: 128, editorMode: 'go' },
    rust: { id: 'rust', label: 'Rust', tier: 'extended', extensions: ['.rs'], compiler: 'rustc', compileRequired: true, defaultTimeLimitMs: 2000, defaultMemoryLimitMb: 128, editorMode: 'rust' },
    kotlin: { id: 'kotlin', label: 'Kotlin', tier: 'extended', extensions: ['.kt'], compiler: 'kotlinc', compileRequired: true, defaultTimeLimitMs: 3000, defaultMemoryLimitMb: 128, editorMode: 'kotlin' },
    ruby: { id: 'ruby', label: 'Ruby', tier: 'extended', extensions: ['.rb'], compiler: 'ruby', compileRequired: false, defaultTimeLimitMs: 2000, defaultMemoryLimitMb: 64, editorMode: 'ruby' },
    php: { id: 'php', label: 'PHP', tier: 'extended', extensions: ['.php'], compiler: 'php', compileRequired: false, defaultTimeLimitMs: 2000, defaultMemoryLimitMb: 64, editorMode: 'php' },
    swift: { id: 'swift', label: 'Swift', tier: 'extended', extensions: ['.swift'], compiler: 'swiftc', compileRequired: true, defaultTimeLimitMs: 2500, defaultMemoryLimitMb: 128, editorMode: 'swift' },
    r: { id: 'r', label: 'R', tier: 'extended', extensions: ['.R'], compiler: 'Rscript', compileRequired: false, defaultTimeLimitMs: 2500, defaultMemoryLimitMb: 128, editorMode: 'r' },
    bash: { id: 'bash', label: 'Bash', tier: 'extended', extensions: ['.sh'], compiler: 'bash', compileRequired: false, defaultTimeLimitMs: 1500, defaultMemoryLimitMb: 64, editorMode: 'shell' }
};

let capabilityCache = null;

function probeBinary(exe, args = ['--version']) {
    try {
        const res = spawnSync(exe, args, { encoding: 'utf8', timeout: 2000, windowsHide: true });
        if (res.error || res.status !== 0) {
            return { available: false, version: null };
        }
        const firstLine = `${res.stdout || ''}\n${res.stderr || ''}`.trim().split(/\r?\n/)[0] || '';
        return { available: true, version: firstLine.slice(0, 120) };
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
        return { available: true, version: `TypeScript ${pkg.version} / Node ${process.version}` };
    } catch {
        return { available: true, version: `Node ${process.version} native type-stripping` };
    }
}

export function clearLanguageCapabilitiesCache() {
    capabilityCache = null;
}

export function getLanguageCapabilities(forceRefresh = false) {
    if (capabilityCache && !forceRefresh) {
        return capabilityCache;
    }

    const pyInv = resolvePythonInvocation();
    const pyVersion = pyInv ? probeBinary(pyInv.exe, [...pyInv.baseArgs.slice(0, pyInv.baseArgs.length - 1), '--version']).version : null;
    const sqliteCheck = pyInv
        ? spawnSync(pyInv.exe, [...pyInv.baseArgs, '-c', 'import sqlite3; print(sqlite3.sqlite_version)'], { encoding: 'utf8', timeout: 2000, windowsHide: true })
        : null;
    const sqliteAvailable = Boolean(sqliteCheck && !sqliteCheck.error && sqliteCheck.status === 0);
    const tsInfo = resolveTypeScriptInfo();
    const gccInfo = probeBinary('gcc', ['--version']);
    const gppInfo = probeBinary('g++', ['--version']);
    const javacInfo = probeBinary('javac', ['-version']);
    const javaInfo = probeBinary('java', ['-version']);
    const javaReady = javacInfo.available && javaInfo.available;

    const capabilities = [
        {
            ...LANGUAGE_SPECS.python,
            runtimeAvailable: Boolean(pyInv),
            version: pyVersion || 'Unavailable',
            executionMode: pyInv ? 'isolated_subprocess' : 'blocked',
            blockerReason: pyInv ? null : 'Python 3 runtime unavailable on worker host.'
        },
        {
            ...LANGUAGE_SPECS.c,
            runtimeAvailable: gccInfo.available,
            version: gccInfo.version || 'Unavailable',
            executionMode: gccInfo.available ? 'isolated_temp_binary' : 'blocked',
            blockerReason: gccInfo.available ? null : 'C compiler (gcc) is not installed on this worker host.'
        },
        {
            ...LANGUAGE_SPECS.cpp,
            runtimeAvailable: gppInfo.available,
            version: gppInfo.version || 'Unavailable',
            executionMode: gppInfo.available ? 'isolated_temp_binary' : 'blocked',
            blockerReason: gppInfo.available ? null : 'C++ compiler (g++) is not installed on this worker host.'
        },
        {
            ...LANGUAGE_SPECS.java,
            runtimeAvailable: javaReady,
            version: javaReady ? (javacInfo.version || javaInfo.version) : 'Unavailable',
            executionMode: javaReady ? 'isolated_jvm_tempdir' : 'blocked',
            blockerReason: javaReady ? null : 'Java JDK (javac/java) is not installed on this worker host.'
        },
        {
            ...LANGUAGE_SPECS.javascript,
            runtimeAvailable: true,
            version: `Node.js ${process.version}`,
            executionMode: 'isolated_worker_vm',
            blockerReason: null
        },
        {
            ...LANGUAGE_SPECS.typescript,
            runtimeAvailable: true,
            version: tsInfo.version,
            executionMode: 'isolated_worker_vm',
            blockerReason: null
        },
        {
            ...LANGUAGE_SPECS.sql,
            runtimeAvailable: sqliteAvailable,
            version: sqliteAvailable ? `SQLite ${String(sqliteCheck.stdout || '').trim()}` : 'Unavailable',
            executionMode: sqliteAvailable ? 'disposable_memory_sqlite' : 'blocked',
            blockerReason: sqliteAvailable ? null : 'Isolated SQLite sandbox runtime unavailable.'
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

    const insideContainerWorker = process.env.SKILLBRIDGE_ISOLATED_CONTAINER === 'true';
    for (const [id, exe, args] of extendedProbes) {
        if (id === 'bash' && !insideContainerWorker) {
            capabilities.push({
                ...LANGUAGE_SPECS[id],
                runtimeAvailable: false,
                version: 'Container-only',
                executionMode: 'blocked',
                blockerReason: 'Shell execution requires isolated Linux container worker.'
            });
            continue;
        }
        const info = probeBinary(exe, args);
        capabilities.push({
            ...LANGUAGE_SPECS[id],
            runtimeAvailable: info.available && insideContainerWorker,
            version: info.available ? info.version : 'Unavailable',
            executionMode: info.available && insideContainerWorker ? 'isolated_container_worker' : 'blocked',
            blockerReason: info.available
                ? (insideContainerWorker ? null : `${LANGUAGE_SPECS[id].label} execution is disabled outside isolated worker containers.`)
                : `${LANGUAGE_SPECS[id].label} toolchain (${exe}) is not installed on this worker host.`
        });
    }

    capabilityCache = capabilities;
    return capabilities;
}

export function getLanguageSpec(language) {
    const id = String(language || '').trim().toLowerCase();
    return getLanguageCapabilities().find((item) => item.id === id) || null;
}
