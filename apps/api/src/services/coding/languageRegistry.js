import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const SUPPORTED_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql'];

export const LANGUAGE_SPECS = {
    python: {
        id: 'python',
        label: 'Python 3',
        runtimeLabel: 'Python 3 (-I Isolated)',
        compileRequired: false,
        defaultTimeLimitMs: 2500,
        defaultMemoryLimitMb: 128,
        editorMode: 'python'
    },
    c: {
        id: 'c',
        label: 'C',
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
        runtimeLabel: 'JDK (javac + java -Xmx128m)',
        compileRequired: true,
        compiler: 'javac',
        defaultTimeLimitMs: 2500,
        defaultMemoryLimitMb: 128,
        editorMode: 'java'
    },
    javascript: {
        id: 'javascript',
        label: 'JavaScript',
        runtimeLabel: 'Node.js Isolated Worker + VM',
        compileRequired: false,
        defaultTimeLimitMs: 1200,
        defaultMemoryLimitMb: 64,
        editorMode: 'javascript'
    },
    typescript: {
        id: 'typescript',
        label: 'TypeScript',
        runtimeLabel: 'TypeScript Diagnostics + Node.js Worker',
        compileRequired: true,
        defaultTimeLimitMs: 1500,
        defaultMemoryLimitMb: 64,
        editorMode: 'typescript'
    },
    sql: {
        id: 'sql',
        label: 'SQL',
        runtimeLabel: 'Isolated Disposable SQLite (:memory:)',
        compileRequired: false,
        defaultTimeLimitMs: 2000,
        defaultMemoryLimitMb: 64,
        editorMode: 'sql'
    }
};

let capabilityCache = null;

function probeBinary(exe, args = ['--version']) {
    try {
        const res = spawnSync(exe, args, { encoding: 'utf8', timeout: 2500, windowsHide: true });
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
        return { available: true, version: `TypeScript ${pkg.version}` };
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
        ? spawnSync(pyInv.exe, [...pyInv.baseArgs, '-c', 'import sqlite3; print(sqlite3.sqlite_version)'], { encoding: 'utf8', timeout: 2500, windowsHide: true })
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
            executionMode: 'isolated_subprocess',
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
            executionMode: 'disposable_memory_sqlite',
            blockerReason: sqliteAvailable ? null : 'Isolated SQLite sandbox runtime unavailable.'
        }
    ];

    capabilityCache = capabilities;
    return capabilities;
}

export function getLanguageSpec(language) {
    const id = String(language || '').trim().toLowerCase();
    return getLanguageCapabilities().find((item) => item.id === id) || null;
}
