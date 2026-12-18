import { V6_EXPANDED_PROBLEMS } from './problemBankV6.js';

function seededPrng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (1664525 * s + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function buildTwoSumPrivateCases() {
    const rand = seededPrng(101);
    const refTwoSum = (nums, target) => {
        const m = new Map();
        for (let i = 0; i < nums.length; i += 1) {
            if (m.has(target - nums[i])) return [m.get(target - nums[i]), i];
            m.set(nums[i], i);
        }
        return [];
    };
    const cases = [
        { args: [[3, 3], 6], expected: [0, 1], hidden: true, category: 'duplicate', weight: 1, seed: 101 },
        { args: [[-10, -3, 4, 8, 12], 5], expected: [1, 3], hidden: true, category: 'negative', weight: 1, seed: 101 },
        { args: [[0, 0], 0], expected: [0, 1], hidden: true, category: 'boundary', weight: 1, seed: 101 },
        { args: [[1000000, -500000, 500000], 0], expected: [1, 2], hidden: true, category: 'large_numbers', weight: 2, seed: 101 },
        { args: [[9, 8, 7, 6, 5, 4, 3, 2, 1], 3], expected: [7, 8], hidden: true, category: 'reverse_sorted', weight: 1, seed: 101 },
        { args: [[-100, 200, -300, 400], 100], expected: [0, 1], hidden: true, category: 'edge', weight: 1, seed: 101 }
    ];
    for (let k = 0; k < 21; k += 1) {
        const len = 25 + k * 20;
        const nums = Array.from({ length: len }, (_, idx) => idx * idx + idx * 3 - 500);
        const i = Math.floor(rand() * (len - 2));
        const j = i + 1 + Math.floor(rand() * (len - i - 1));
        const target = nums[i] + nums[j];
        cases.push({
            args: [nums, target],
            expected: refTwoSum(nums, target),
            hidden: true,
            category: k >= 15 ? 'stress' : 'randomized',
            weight: k >= 15 ? 2 : 1,
            seed: 101 + k
        });
    }
    return cases;
}

function buildBracketsPrivateCases() {
    const fixed = [
        ['', true, 'empty'],
        ['(', false, 'boundary'],
        [')(', false, 'edge'],
        ['({[]})', true, 'edge'],
        ['([)]', false, 'adversarial'],
        ['{[(())]}', true, 'nested'],
        ['((((((', false, 'unclosed'],
        ['}}}}', false, 'closing_only'],
        ['()'.repeat(200), true, 'stress'],
        ['('.repeat(150) + ')'.repeat(150), true, 'stress'],
        ['('.repeat(120) + ']'.repeat(120), false, 'mismatch_stress'],
        ['[{()()}({[]})]({}[({})])', true, 'complex']
    ];
    const rand = seededPrng(202);
    const open = ['(', '[', '{'];
    const close = { '(': ')', '[': ']', '{': '}' };
    const extra = [];
    for (let k = 0; k < 15; k += 1) {
        let s = '';
        const st = [];
        const pairs = 10 + k * 8;
        for (let p = 0; p < pairs; p += 1) {
            const b = open[Math.floor(rand() * 3)];
            s += b;
            st.push(b);
            if (rand() > 0.45 && st.length) s += close[st.pop()];
        }
        while (st.length) s += close[st.pop()];
        const valid = k % 2 === 0;
        const mutated = valid ? s : (s.slice(0, Math.floor(s.length / 2)) + (s[0] === '(' ? ']' : ')') + s.slice(Math.floor(s.length / 2)));
        extra.push([mutated, valid, k >= 10 ? 'stress' : 'randomized']);
    }
    return [...fixed, ...extra].map(([s, expected, category], idx) => ({
        args: [s],
        expected,
        hidden: true,
        category,
        weight: category === 'stress' || category === 'adversarial' ? 2 : 1,
        seed: 202 + idx
    }));
}

function buildMergeIntervalsPrivateCases() {
    const refMerge = (intervals) => {
        if (!intervals.length) return [];
        const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
        const out = [[...sorted[0]]];
        for (let i = 1; i < sorted.length; i += 1) {
            if (sorted[i][0] <= out[out.length - 1][1]) out[out.length - 1][1] = Math.max(out[out.length - 1][1], sorted[i][1]);
            else out.push([...sorted[i]]);
        }
        return out;
    };
    const rawInputs = [
        [],
        [[5, 5]],
        [[6, 8], [1, 4], [2, 5]],
        [[-10, -5], [-6, 0], [1, 3]],
        [[1, 10], [2, 3], [4, 8]],
        [[1, 2], [3, 4], [5, 6]],
        [[10, 12], [1, 3], [3, 6], [6, 10]],
        [[0, 0], [0, 0], [0, 1]]
    ];
    const rand = seededPrng(303);
    for (let k = 0; k < 19; k += 1) {
        const items = [];
        for (let j = 0; j < 20 + k * 12; j += 1) {
            const s = Math.floor(rand() * 200) - 50;
            items.push([s, s + Math.floor(rand() * 20)]);
        }
        rawInputs.push(items);
    }
    return rawInputs.map((arr, i) => ({
        args: [arr],
        expected: refMerge(arr),
        hidden: true,
        category: i === 0 ? 'empty' : (i >= 18 ? 'stress' : 'edge'),
        weight: i >= 18 ? 2 : 1,
        seed: 303 + i
    }));
}

function buildRateLimiter111PrivateCases() {
    const refLimiter = (timestamps, windowMs, limit) => {
        const accepted = [];
        const res = [];
        let head = 0;
        for (const t of timestamps) {
            while (head < accepted.length && accepted[head] <= t - windowMs) head += 1;
            if (accepted.length - head < limit) {
                accepted.push(t);
                res.push(true);
            } else {
                res.push(false);
            }
        }
        return res;
    };
    const inputs = [
        [[], 1000, 3],
        [[10, 20, 30], 100, 1],
        [[100, 100, 100, 100], 50, 2],
        [[0, 1000, 2000, 3000], 1000, 1],
        [[0, 999, 1000, 1999], 1000, 1],
        [[1, 2, 3, 4, 5, 6], 10, 10],
        [[50, 60, 70, 149, 150, 160], 100, 2],
        [[1000000, 1000100, 1000200, 1001100], 1000, 2]
    ];
    const rand = seededPrng(404);
    for (let k = 0; k < 103; k += 1) {
        const len = 12 + (k % 25) * 4;
        const ts = [];
        let cur = Math.floor(rand() * 100);
        for (let idx = 0; idx < len; idx += 1) {
            cur += Math.floor(rand() * 120);
            ts.push(cur);
        }
        const windowMs = 150 + (k % 7) * 80;
        const limit = 1 + (k % 5);
        inputs.push([ts, windowMs, limit]);
    }
    return inputs.map((args, i) => ({
        args,
        expected: refLimiter(...args),
        hidden: true,
        category: i === 0 ? 'empty' : (i >= 90 ? 'stress' : 'randomized'),
        weight: i >= 90 ? 2 : 1,
        seed: 404 + i
    }));
}

function buildCoinChangePrivateCases() {
    const refCoin = (coins, amount) => {
        const dp = Array(amount + 1).fill(Infinity);
        dp[0] = 0;
        for (let a = 1; a <= amount; a += 1) {
            for (const c of coins) if (a - c >= 0) dp[a] = Math.min(dp[a], dp[a - c] + 1);
        }
        return dp[amount] === Infinity ? -1 : dp[amount];
    };
    const inputs = [
        [[1], 0], [[2], 3], [[1, 3, 4], 6], [[2, 5, 10, 1], 27],
        [[186, 419, 83, 408], 6249], [[5, 10], 3], [[7], 49], [[3, 7, 11], 21],
        [[1, 5, 10, 25], 99], [[2, 4, 6], 15], [[1, 2, 5], 100], [[9, 6, 5, 1], 11]
    ];
    return inputs.map((args, i) => ({
        args,
        expected: refCoin(...args),
        hidden: true,
        category: i >= 9 ? 'stress' : 'dp_edge',
        weight: i === 4 ? 3 : 1,
        seed: 505 + i
    }));
}

function buildRotatedSearchPrivateCases() {
    const refSearch = (nums, target) => {
        let l = 0;
        let r = nums.length - 1;
        while (l <= r) {
            const m = Math.floor((l + r) / 2);
            if (nums[m] === target) return m;
            if (nums[l] <= nums[m]) {
                if (nums[l] <= target && target < nums[m]) r = m - 1;
                else l = m + 1;
            } else if (nums[m] < target && target <= nums[r]) l = m + 1;
            else r = m - 1;
        }
        return -1;
    };
    const inputs = [
        [[], 5], [[1], 1], [[1], 0], [[5, 1, 3], 3], [[5, 1, 3], 5],
        [[6, 7, 8, 1, 2, 3, 4, 5], 6], [[6, 7, 8, 1, 2, 3, 4, 5], 5],
        [[10, 20, 30, 40, 50], 30], [[-10, -5, 0, -30, -20], -20], [[3, 1], 1]
    ];
    const large = Array.from({ length: 500 }, (_, i) => ((i + 320) % 500) * 2);
    inputs.push([large, 640], [large, 641]);
    return inputs.map((args, i) => ({
        args,
        expected: refSearch(...args),
        hidden: true,
        category: i >= 10 ? 'stress' : 'binary_search',
        weight: i >= 10 ? 2 : 1,
        seed: 606 + i
    }));
}

function buildSubarraySumPrivateCases() {
    const refSub = (nums, k) => {
        const seen = new Map([[0, 1]]);
        let sum = 0;
        let count = 0;
        for (const n of nums) {
            sum += n;
            count += seen.get(sum - k) || 0;
            seen.set(sum, (seen.get(sum) || 0) + 1);
        }
        return count;
    };
    const inputs = [
        [[1, 1, 1], 2], [[1, 2, 3], 3], [[0, 0, 0], 0], [[-1, -1, 1], 0],
        [[3, 4, 7, 2, -3, 1, 4, 2], 7], [[], 0], [[5], 5], [[5], 3],
        [[10, -10, 10, -10, 10], 0], [[1, 2, 1, 2, 1], 3], [[100, -50, 50], 100],
        [Array.from({ length: 120 }, (_, i) => (i % 5) - 2), 2]
    ];
    return inputs.map((args, i) => ({
        args,
        expected: refSub(...args),
        hidden: true,
        category: i >= 10 ? 'stress' : 'prefix_sum',
        weight: 1,
        seed: 707 + i
    }));
}

function buildBfsShortestPathPrivateCases() {
    const refBfs = (n, edges, src, dst) => {
        if (src === dst) return 0;
        const adj = Array.from({ length: n }, () => []);
        for (const [u, v] of edges) { adj[u].push(v); adj[v].push(u); }
        const dist = Array(n).fill(-1);
        dist[src] = 0;
        const q = [src];
        for (let head = 0; head < q.length; head += 1) {
            const u = q[head];
            for (const v of adj[u]) {
                if (dist[v] === -1) {
                    dist[v] = dist[u] + 1;
                    if (v === dst) return dist[v];
                    q.push(v);
                }
            }
        }
        return -1;
    };
    const inputs = [
        [2, [], 0, 1],
        [1, [], 0, 0],
        [4, [[0, 1], [1, 2], [2, 3]], 0, 3],
        [5, [[0, 1], [0, 2], [1, 3], [2, 4]], 3, 4],
        [6, [[0, 1], [1, 2], [3, 4], [4, 5]], 0, 5],
        [5, [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4]], 0, 4],
        [6, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 3]], 0, 5],
        [4, [[0, 1], [1, 2], [2, 0]], 0, 2],
        [3, [[0, 1]], 1, 2],
        [5, [[0, 1], [1, 2], [0, 2], [2, 3], [3, 4]], 1, 4],
        [12, Array.from({ length: 11 }, (_, i) => [i, i + 1]), 0, 11],
        [12, [...Array.from({ length: 11 }, (_, i) => [i, i + 1]), [0, 11]], 0, 11]
    ];
    return inputs.map((args, i) => ({
        args,
        expected: refBfs(...args),
        hidden: true,
        category: i >= 10 ? 'stress' : 'graph',
        weight: 1,
        seed: 808 + i
    }));
}

function buildSqlSalaryTests() {
    const makeRows = (rows) => rows.map((r) => `INSERT INTO employees(id, name, department, salary) VALUES (${r[0]}, '${r[1]}', '${r[2]}', ${r[3]});`).join('\n');
    const hiddenSets = [
        { rows: [[1, 'Dia', 'Data', 95000]], expected: [['Data', 1, 95000]] },
        { rows: [[1, 'A', 'Eng', 80000], [2, 'B', 'Eng', 120000], [3, 'C', 'Ops', 70000]], expected: [['Eng', 2, 120000], ['Ops', 1, 70000]] },
        { rows: [[1, 'A', 'Cloud', 100], [2, 'B', 'AI', 200], [3, 'C', 'Backend', 150]], expected: [['AI', 1, 200], ['Backend', 1, 150], ['Cloud', 1, 100]] },
        { rows: [[1, 'X', 'QA', 55000], [2, 'Y', 'QA', 55000], [3, 'Z', 'QA', 55000]], expected: [['QA', 3, 55000]] },
        { rows: [[1, 'A', 'Sec', 99000], [2, 'B', 'Sec', 125000], [3, 'C', 'ML', 110000], [4, 'D', 'ML', 110000]], expected: [['ML', 2, 110000], ['Sec', 2, 125000]] },
        { rows: [[1, 'A', 'Zeta', 40000], [2, 'B', 'Alpha', 40000]], expected: [['Alpha', 1, 40000], ['Zeta', 1, 40000]] },
        { rows: [], expected: [] },
        { rows: [[1, 'A', 'Core', 0], [2, 'B', 'Core', 100]], expected: [['Core', 2, 100]] },
        { rows: [[1, 'A', 'Fin', 300], [2, 'B', 'Fin', 200], [3, 'C', 'Fin', 100]], expected: [['Fin', 3, 300]] },
        { rows: [[1, 'A', 'D1', 10], [2, 'B', 'D2', 20], [3, 'C', 'D3', 30], [4, 'D', 'D4', 40]], expected: [['D1', 1, 10], ['D2', 1, 20], ['D3', 1, 30], ['D4', 1, 40]] },
        { rows: Array.from({ length: 12 }, (_, i) => [i + 1, `E${i}`, i % 2 === 0 ? 'Platform' : 'Security', (i + 1) * 1000]), expected: [['Platform', 6, 11000], ['Security', 6, 12000]] },
        { rows: [[1, 'One', 'UX', 85000], [2, 'Two', 'UX', 92000], [3, 'Three', 'Data', 88000]], expected: [['Data', 1, 88000], ['UX', 2, 92000]] }
    ];
    return hiddenSets.map((item, idx) => ({
        sqlSetup: makeRows(item.rows),
        expected: item.expected,
        hidden: true,
        category: idx === 6 ? 'empty' : (idx >= 10 ? 'stress' : 'sql_edge'),
        weight: 1,
        seed: 909 + idx
    }));
}

function buildSqlPlacementFunnelTests() {
    const makeSql = (students, apps) => [
        ...students.map((s) => `INSERT INTO sql_students(id, name, branch) VALUES (${s[0]}, '${s[1]}', '${s[2]}');`),
        ...apps.map((a) => `INSERT INTO sql_applications(id, student_id, status) VALUES (${a[0]}, ${a[1]}, '${a[2]}');`)
    ].join('\n');

    const hiddenSets = [
        { students: [[1, 'Asha', 'CSE']], apps: [[1, 1, 'offered']], expected: [['CSE', 1, 1]] },
        { students: [[1, 'Asha', 'CSE'], [2, 'Dev', 'CSE']], apps: [[1, 1, 'applied'], [2, 2, 'rejected']], expected: [['CSE', 0, 2]] },
        { students: [[1, 'Mia', 'ECE'], [2, 'Raj', 'IT'], [3, 'Leo', 'IT']], apps: [[1, 1, 'offered'], [2, 2, 'offered'], [3, 3, 'offered']], expected: [['IT', 2, 2], ['ECE', 1, 1]] },
        { students: [], apps: [], expected: [] },
        { students: [[1, 'S1', 'CSE'], [2, 'S2', 'CSE'], [3, 'S3', 'CSE']], apps: [[1, 1, 'offered'], [2, 2, 'shortlisted'], [3, 3, 'offered']], expected: [['CSE', 2, 3]] },
        { students: [[1, 'K1', 'AI']], apps: [], expected: [['AI', 0, 1]] },
        { students: [[1, 'A', 'ME'], [2, 'B', 'CE']], apps: [[1, 1, 'offered'], [2, 2, 'offered']], expected: [['CE', 1, 1], ['ME', 1, 1]] },
        { students: [[1, 'A', 'IT'], [2, 'B', 'IT'], [3, 'C', 'CS']], apps: [[1, 1, 'offered'], [2, 1, 'offered'], [3, 3, 'offered']], expected: [['IT', 2, 2], ['CS', 1, 1]] },
        { students: [[1, 'A', 'B2'], [2, 'B', 'B1']], apps: [[1, 1, 'applied'], [2, 2, 'applied']], expected: [['B1', 0, 1], ['B2', 0, 1]] },
        { students: [[1, 'A', 'CSE'], [2, 'B', 'ECE'], [3, 'C', 'EEE']], apps: [[1, 2, 'offered'], [2, 3, 'offered']], expected: [['ECE', 1, 1], ['EEE', 1, 1], ['CSE', 0, 1]] },
        { students: Array.from({ length: 10 }, (_, i) => [i + 1, `S${i}`, i < 6 ? 'CSE' : 'ECE']), apps: Array.from({ length: 8 }, (_, i) => [i + 1, i + 1, i % 2 === 0 ? 'offered' : 'rejected']), expected: [['CSE', 3, 6], ['ECE', 1, 4]] },
        { students: [[1, 'Z', 'DS'], [2, 'Y', 'DS'], [3, 'X', 'ML']], apps: [[1, 1, 'offered'], [2, 2, 'offered'], [3, 3, 'offered']], expected: [['DS', 2, 2], ['ML', 1, 1]] }
    ];
    return hiddenSets.map((item, idx) => ({
        sqlSetup: makeSql(item.students, item.apps),
        expected: item.expected,
        hidden: true,
        category: idx === 3 ? 'empty' : (idx >= 10 ? 'stress' : 'sql_join'),
        weight: 1,
        seed: 950 + idx
    }));
}

const SEVEN_ALGO_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript', 'typescript'];

function algoStubs(fnName, jsArgs, tsSig, tsRet, pySig, pyRet, cppSig, cppRet, javaSig, javaRet, cSig, cRet, defaultJsRet = 'null', defaultCppRet = '{}', defaultJavaRet = '0', defaultCRet = '0') {
    return {
        javascript: `function ${fnName}(${jsArgs}) {\n  // Write your code here\n  return ${defaultJsRet};\n}`,
        typescript: `function ${fnName}(${tsSig}): ${tsRet} {\n  // Write your code here\n  return ${defaultJsRet};\n}`,
        python: `class Solution:\n    def ${fnName}(self, ${pySig}) -> ${pyRet}:\n        # Write your code here\n        return ${defaultJsRet === 'false' ? 'False' : (defaultJsRet === '[]' ? '[]' : '0')}`,
        cpp: `#include <bits/stdc++.h>\nusing namespace std;\n\nclass Solution {\npublic:\n    ${cppRet} ${fnName}(${cppSig}) {\n        // Write your code here\n        return ${defaultCppRet};\n    }\n};`,
        java: `import java.util.*;\n\nclass Solution {\n    public ${javaRet} ${fnName}(${javaSig}) {\n        // Write your code here\n        return ${defaultJavaRet};\n    }\n}`,
        c: `#include <stdlib.h>\n#include <stdbool.h>\n\n${cRet} ${fnName}(${cSig}) {\n    // Write your code here\n    return ${defaultCRet};\n}`
    };
}

export const CANONICAL_PROBLEMS = [
    {
        order: 1,
        slug: 'two-sum-indices',
        title: 'Two Sum Target Indices',
        difficulty: 'easy',
        category: 'Arrays & Hash Maps',
        topicTags: ['arrays', 'hash-map'],
        companies: [],
        points: 100,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given an integer array `nums` and an integer `target`, return the zero-based indices `[i, j]` (`i < j`) of the two numbers that add up to `target`.',
        inputFormat: 'nums: integer[], target: integer',
        outputFormat: 'Pair of zero-based indices [i, j].',
        constraints: '2 <= nums.length <= 10^4; -10^6 <= nums[i] <= 10^6; exactly one valid pair exists.',
        sampleExplanation: 'For nums=[2, 7, 11, 15], target=9 -> nums[0] + nums[1] = 2 + 7 = 9, returning [0, 1].',
        hints: [
            'Use a hash map storing value -> index while scanning once so complement (target - nums[i]) lookup runs in O(1).',
            'Watch out for duplicate numbers like [3, 3] with target 6 — check the map before inserting the current index.'
        ],
        editorial: {
            approach: 'Single-pass Hash Map',
            timeComplexity: 'O(n)',
            spaceComplexity: 'O(n)',
            summary: 'Store each visited number index in a map; before inserting nums[i], check whether (target - nums[i]) is already present.'
        },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'twoSum',
        starterCode: algoStubs(
            'twoSum',
            'nums, target', 'nums: number[], target: number', 'number[]',
            'nums: list[int], target: int', 'list[int]',
            'vector<int>& nums, int target', 'vector<int>',
            'int[] nums, int target', 'int[]',
            'int* nums, int numsSize, int target, int* returnSize', 'int*',
            '[]', '{}', 'new int[]{}', 'NULL'
        ),
        referenceSolution: {
            javascript: 'function twoSum(nums, target) { const m = new Map(); for (let i = 0; i < nums.length; i++) { const d = target - nums[i]; if (m.has(d)) return [m.get(d), i]; m.set(nums[i], i); } return []; }',
            typescript: 'function twoSum(nums: number[], target: number): number[] { const m = new Map<number, number>(); for (let i = 0; i < nums.length; i++) { const d = target - nums[i]; if (m.has(d)) return [m.get(d)!, i]; m.set(nums[i], i); } return []; }',
            python: 'class Solution:\n    def twoSum(self, nums, target):\n        m = {}\n        for i, v in enumerate(nums):\n            if target - v in m: return [m[target - v], i]\n            m[v] = i\n        return []'
        },
        testCases: [
            { args: [[2, 7, 11, 15], 9], expected: [0, 1], hidden: false, category: 'sample' },
            { args: [[3, 2, 4], 6], expected: [1, 2], hidden: false, category: 'sample' },
            { args: [[1, 5, 9], 10], expected: [0, 2], hidden: false, category: 'sample' },
            ...buildTwoSumPrivateCases()
        ]
    },
    {
        order: 2,
        slug: 'valid-parentheses-stack',
        title: 'Balanced Brackets Validator',
        difficulty: 'easy',
        category: 'Stacks & Strings',
        topicTags: ['stack', 'strings'],
        companies: [],
        points: 100,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given a string `s` containing only `(`, `)`, `{`, `}`, `[`, `]`, return `true` if every opening bracket is closed in strict LIFO order, otherwise `false`.',
        inputFormat: 's: string',
        outputFormat: 'Boolean indicating whether all brackets balance properly.',
        constraints: '0 <= s.length <= 10^4',
        sampleExplanation: '`()[]{}` closes every pair cleanly in order, whereas `(]` closes the wrong bracket.',
        hints: ['Use a LIFO stack pushing opening symbols and matching against closing symbols.'],
        editorial: { approach: 'LIFO Stack Validation', timeComplexity: 'O(n)', spaceComplexity: 'O(n)', summary: 'Push opening delimiters; on closing delimiter pop and confirm exact match.' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'isValidBrackets',
        starterCode: algoStubs(
            'isValidBrackets',
            's', 's: string', 'boolean',
            's: str', 'bool',
            'string s', 'bool',
            'String s', 'boolean',
            'const char* s', 'bool',
            'false', 'false', 'false', 'false'
        ),
        referenceSolution: {
            javascript: 'function isValidBrackets(s) { const p = { ")": "(", "}": "{", "]": "[" }; const st = []; for (const c of s) { if (c in p) { if (st.pop() !== p[c]) return false; } else st.push(c); } return st.length === 0; }',
            python: 'class Solution:\n    def isValidBrackets(self, s):\n        p = {")": "(", "}": "{", "]": "["}\n        st = []\n        for c in s:\n            if c in p:\n                if not st or st.pop() != p[c]: return False\n            else: st.append(c)\n        return len(st) == 0'
        },
        testCases: [
            { args: ['()[]{}'], expected: true, hidden: false, category: 'sample' },
            { args: ['(]'], expected: false, hidden: false, category: 'sample' },
            { args: ['{[()]}'], expected: true, hidden: false, category: 'sample' },
            ...buildBracketsPrivateCases()
        ]
    },
    {
        order: 3,
        slug: 'merge-overlapping-intervals',
        title: 'Merge Overlapping Intervals',
        difficulty: 'medium',
        category: 'Sorting & Intervals',
        topicTags: ['sorting', 'intervals', 'greedy'],
        companies: [],
        points: 150,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given an array of `[start, end]` intervals, merge all overlapping intervals and return sorted non-overlapping intervals.',
        inputFormat: 'intervals: number[][]',
        outputFormat: 'Sorted 2D array of merged [start, end] ranges.',
        constraints: '0 <= intervals.length <= 10^4',
        sampleExplanation: '[1,3] and [2,6] overlap at [2,3] and merge into [1,6].',
        hints: ['Sort intervals by start coordinate ascending first.'],
        editorial: { approach: 'Sort + Linear Sweep', timeComplexity: 'O(n log n)', spaceComplexity: 'O(n)', summary: 'Sort intervals by start and extend the tail end whenever nextStart <= currentEnd.' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'mergeIntervals',
        starterCode: algoStubs(
            'mergeIntervals',
            'intervals', 'intervals: number[][]', 'number[][]',
            'intervals: list[list[int]]', 'list[list[int]]',
            'vector<vector<int>>& intervals', 'vector<vector<int>>',
            'int[][] intervals', 'int[][]',
            'int** intervals, int intervalsSize, int* returnSize', 'int**',
            '[]', '{}', 'new int[0][]', 'NULL'
        ),
        referenceSolution: {
            javascript: 'function mergeIntervals(intervals) { if (!intervals.length) return []; const s = [...intervals].sort((a, b) => a[0] - b[0]); const out = [[...s[0]]]; for (let i = 1; i < s.length; i++) { const last = out[out.length - 1]; if (s[i][0] <= last[1]) last[1] = Math.max(last[1], s[i][1]); else out.push([...s[i]]); } return out; }',
            python: 'def mergeIntervals(intervals):\n    if not intervals: return []\n    s = sorted(intervals, key=lambda x: x[0])\n    out = [list(s[0])]\n    for a, b in s[1:]:\n        if a <= out[-1][1]: out[-1][1] = max(out[-1][1], b)\n        else: out.append([a, b])\n    return out'
        },
        testCases: [
            { args: [[[1, 3], [2, 6], [8, 10], [15, 18]]], expected: [[1, 6], [8, 10], [15, 18]], hidden: false, category: 'sample' },
            { args: [[[1, 4], [4, 5]]], expected: [[1, 5]], hidden: false, category: 'sample' },
            { args: [[[2, 3], [4, 5], [1, 10]]], expected: [[1, 10]], hidden: false, category: 'sample' },
            ...buildMergeIntervalsPrivateCases()
        ]
    },
    {
        order: 4,
        slug: 'sliding-window-rate-limiter',
        title: 'API Sliding Window Rate Limiter',
        difficulty: 'medium',
        category: 'System Design & Queues',
        topicTags: ['sliding-window', 'queue', 'system-design'],
        companies: [],
        points: 200,
        timeLimitMs: 1800,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given sorted request timestamps (ms) `timestamps`, `windowMs`, and `limit`, return an array of booleans indicating whether each request is allowed (at most `limit` accepted requests inside `(t - windowMs, t]`).',
        inputFormat: 'timestamps: number[], windowMs: number, limit: number',
        outputFormat: 'Boolean array matching timestamps.length.',
        constraints: '0 <= timestamps.length <= 5000; windowMs >= 1; limit >= 1; stress suite covers 114 evaluation scenarios.',
        sampleExplanation: 'At 300ms, window (-700, 300] already accepted 100 and 200 when limit = 2, so 300ms returns false.',
        hints: ['Store only accepted timestamps in a queue or array with a moving head pointer.'],
        editorial: { approach: 'Monotonic Queue Sliding Window', timeComplexity: 'O(n)', spaceComplexity: 'O(limit)', summary: 'Advance the queue head while oldestAccepted <= t - windowMs; accept iff active count < limit.' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'evaluateRateLimits',
        starterCode: algoStubs(
            'evaluateRateLimits',
            'timestamps, windowMs, limit', 'timestamps: number[], windowMs: number, limit: number', 'boolean[]',
            'timestamps: list[int], windowMs: int, limit: int', 'list[bool]',
            'vector<int>& timestamps, int windowMs, int limit', 'vector<bool>',
            'int[] timestamps, int windowMs, int limit', 'boolean[]',
            'int* timestamps, int size, int windowMs, int limit, int* returnSize', 'bool*',
            '[]', '{}', 'new boolean[0]', 'NULL'
        ),
        referenceSolution: {
            javascript: 'function evaluateRateLimits(timestamps, windowMs, limit) { const a = []; const r = []; let h = 0; for (const t of timestamps) { while (h < a.length && a[h] <= t - windowMs) h++; if (a.length - h < limit) { a.push(t); r.push(true); } else r.push(false); } return r; }',
            python: 'def evaluateRateLimits(timestamps, windowMs, limit):\n    a, r, h = [], [], 0\n    for t in timestamps:\n        while h < len(a) and a[h] <= t - windowMs: h += 1\n        if len(a) - h < limit:\n            a.append(t); r.append(True)\n        else: r.append(False)\n    return r'
        },
        testCases: [
            { args: [[100, 200, 300, 1200], 1000, 2], expected: [true, true, false, true], hidden: false, category: 'sample' },
            { args: [[0, 500, 1000], 1000, 1], expected: [true, false, true], hidden: false, category: 'sample' },
            { args: [[10, 20], 100, 3], expected: [true, true], hidden: false, category: 'sample' },
            ...buildRateLimiter111PrivateCases()
        ]
    },
    {
        order: 5,
        slug: 'coin-change-min-ways',
        title: 'Minimum Coins Change',
        difficulty: 'medium',
        category: 'Dynamic Programming',
        topicTags: ['dynamic-programming', 'arrays'],
        companies: [],
        points: 200,
        timeLimitMs: 1800,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given coin denominations `coins` and target `amount`, return the minimum number of coins required to make up `amount`, or `-1` if impossible.',
        inputFormat: 'coins: number[], amount: number',
        outputFormat: 'Integer minimum coin count or -1.',
        constraints: '1 <= coins.length <= 12; 0 <= amount <= 10^4',
        sampleExplanation: '11 = 5 + 5 + 1 uses 3 coins cleanly.',
        hints: ['Bottom-up DP: dp[a] = min(dp[a], dp[a - c] + 1) across every coin denomination.'],
        editorial: { approach: 'Bottom-Up Unbounded Knapsack DP', timeComplexity: 'O(amount * len(coins))', spaceComplexity: 'O(amount)', summary: 'Compute minimal coins iteratively from subproblem amount 0..amount.' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'minCoins',
        starterCode: algoStubs(
            'minCoins',
            'coins, amount', 'coins: number[], amount: number', 'number',
            'coins: list[int], amount: int', 'int',
            'vector<int>& coins, int amount', 'int',
            'int[] coins, int amount', 'int',
            'int* coins, int coinsSize, int amount', 'int',
            '-1', '-1', '-1', '-1'
        ),
        referenceSolution: {
            javascript: 'function minCoins(coins, amount) { const dp = new Array(amount + 1).fill(Infinity); dp[0] = 0; for (let a = 1; a <= amount; a++) { for (const c of coins) if (a - c >= 0) dp[a] = Math.min(dp[a], dp[a - c] + 1); } return dp[amount] === Infinity ? -1 : dp[amount]; }',
            python: 'def minCoins(coins, amount):\n    dp = [amount + 1] * (amount + 1)\n    dp[0] = 0\n    for a in range(1, amount + 1):\n        for c in coins:\n            if a - c >= 0 and dp[a - c] + 1 < dp[a]: dp[a] = dp[a - c] + 1\n    return -1 if dp[amount] > amount else dp[amount]'
        },
        testCases: [
            { args: [[1, 2, 5], 11], expected: 3, hidden: false, category: 'sample' },
            { args: [[2], 3], expected: -1, hidden: false, category: 'sample' },
            { args: [[1, 5, 10], 12], expected: 3, hidden: false, category: 'sample' },
            ...buildCoinChangePrivateCases()
        ]
    },
    {
        order: 6,
        slug: 'binary-search-rotated',
        title: 'Search in Rotated Sorted Array',
        difficulty: 'hard',
        category: 'Binary Search',
        topicTags: ['binary-search', 'arrays'],
        companies: [],
        points: 250,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given a strictly increasing integer array rotated at an unknown pivot `nums` and an integer `target`, return the index of `target` in O(log n) time, or `-1` if absent.',
        inputFormat: 'nums: number[], target: number',
        outputFormat: 'Zero-based integer index or -1.',
        constraints: '0 <= nums.length <= 10^4; all elements unique',
        sampleExplanation: 'In [4,5,6,7,0,1,2], 0 sits at index 4.',
        hints: ['At every midpoint m, at least one of [l..m] or [m..r] is strictly sorted.'],
        editorial: { approach: 'Modified Binary Search', timeComplexity: 'O(log n)', spaceComplexity: 'O(1)', summary: 'Identify the sorted half first, then check whether target falls inside its bounds.' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'searchRotated',
        starterCode: algoStubs(
            'searchRotated',
            'nums, target', 'nums: number[], target: number', 'number',
            'nums: list[int], target: int', 'int',
            'vector<int>& nums, int target', 'int',
            'int[] nums, int target', 'int',
            'int* nums, int numsSize, int target', 'int',
            '-1', '-1', '-1', '-1'
        ),
        referenceSolution: {
            javascript: 'function searchRotated(nums, target) { let l = 0, r = nums.length - 1; while (l <= r) { const m = (l + r) >> 1; if (nums[m] === target) return m; if (nums[l] <= nums[m]) { if (nums[l] <= target && target < nums[m]) r = m - 1; else l = m + 1; } else if (nums[m] < target && target <= nums[r]) l = m + 1; else r = m - 1; } return -1; }',
            python: 'def searchRotated(nums, target):\n    l, r = 0, len(nums) - 1\n    while l <= r:\n        m = (l + r) // 2\n        if nums[m] == target: return m\n        if nums[l] <= nums[m]:\n            if nums[l] <= target < nums[m]: r = m - 1\n            else: l = m + 1\n        elif nums[m] < target <= nums[r]: l = m + 1\n        else: r = m - 1\n    return -1'
        },
        testCases: [
            { args: [[4, 5, 6, 7, 0, 1, 2], 0], expected: 4, hidden: false, category: 'sample' },
            { args: [[4, 5, 6, 7, 0, 1, 2], 3], expected: -1, hidden: false, category: 'sample' },
            { args: [[7, 8, 1, 2, 3, 4], 8], expected: 1, hidden: false, category: 'sample' },
            ...buildRotatedSearchPrivateCases()
        ]
    },
    {
        order: 7,
        slug: 'subarray-sum-equals-k',
        title: 'Subarray Sum Equals K',
        difficulty: 'medium',
        category: 'Prefix Sums & Hashing',
        topicTags: ['prefix-sum', 'hash-map', 'arrays'],
        companies: [],
        points: 180,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given an integer array `nums` (may contain negatives and zeros) and integer `k`, return the total count of contiguous subarrays whose sum equals `k`.',
        inputFormat: 'nums: number[], k: number',
        outputFormat: 'Integer count of matching contiguous subarrays.',
        constraints: '0 <= nums.length <= 10^4; -10^5 <= nums[i], k <= 10^5',
        sampleExplanation: 'In [1,1,1] with k=2, indices [0..1] and [1..2] both sum to 2.',
        hints: ['Track prefix sum frequencies; initialize map with {0: 1} before iterating.'],
        editorial: { approach: 'Prefix Sum Frequency Map', timeComplexity: 'O(n)', spaceComplexity: 'O(n)', summary: 'At running prefixSum, count prior occurrences of (prefixSum - k).' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'subarraySumCount',
        starterCode: algoStubs(
            'subarraySumCount',
            'nums, k', 'nums: number[], k: number', 'number',
            'nums: list[int], k: int', 'int',
            'vector<int>& nums, int k', 'int',
            'int[] nums, int k', 'int',
            'int* nums, int numsSize, int k', 'int',
            '0', '0', '0', '0'
        ),
        referenceSolution: {
            javascript: 'function subarraySumCount(nums, k) { const m = new Map([[0, 1]]); let s = 0, c = 0; for (const x of nums) { s += x; c += m.get(s - k) || 0; m.set(s, (m.get(s) || 0) + 1); } return c; }',
            python: 'class Solution:\n    def subarraySumCount(self, nums, k):\n        m = {0: 1}\n        s = 0\n        c = 0\n        for x in nums:\n            s += x\n            c += m.get(s - k, 0)\n            m[s] = m.get(s, 0) + 1\n        return c'
        },
        testCases: [
            { args: [[1, 1, 1], 2], expected: 2, hidden: false, category: 'sample' },
            { args: [[1, 2, 3], 3], expected: 2, hidden: false, category: 'sample' },
            { args: [[-1, -1, 1], 0], expected: 1, hidden: false, category: 'sample' },
            ...buildSubarraySumPrivateCases()
        ]
    },
    {
        order: 8,
        slug: 'graph-shortest-path-bfs',
        title: 'Shortest Path in Unweighted Graph',
        difficulty: 'hard',
        category: 'Graphs & BFS',
        topicTags: ['graphs', 'bfs', 'shortest-path'],
        companies: [],
        points: 250,
        timeLimitMs: 1800,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given `n` vertices (`0..n-1`), undirected `edges` pairs `[u, v]`, `src`, and `dst`, return the shortest edge distance between `src` and `dst`, or `-1` if unreachable.',
        inputFormat: 'n: number, edges: number[][], src: number, dst: number',
        outputFormat: 'Minimum edge count or -1.',
        constraints: '1 <= n <= 10^4; 0 <= edges.length <= 2*10^4',
        sampleExplanation: 'Node 0 connects to 2 in 1 edge rather than walking 0->1->2.',
        hints: ['Build an adjacency list and run Breadth-First Search starting from src.'],
        editorial: { approach: 'Unweighted BFS', timeComplexity: 'O(V + E)', spaceComplexity: 'O(V + E)', summary: 'Traverse layer-by-layer with a distance array; first visit to dst is guaranteed optimal.' },
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'shortestPathBfs',
        starterCode: algoStubs(
            'shortestPathBfs',
            'n, edges, src, dst', 'n: number, edges: number[][], src: number, dst: number', 'number',
            'n: int, edges: list[list[int]], src: int, dst: int', 'int',
            'int n, vector<vector<int>>& edges, int src, int dst', 'int',
            'int n, int[][] edges, int src, int dst', 'int',
            'int n, int** edges, int edgesSize, int src, int dst', 'int',
            '-1', '-1', '-1', '-1'
        ),
        referenceSolution: {
            javascript: 'function shortestPathBfs(n, edges, src, dst) { if (src === dst) return 0; const adj = Array.from({ length: n }, () => []); for (const [u, v] of edges) { adj[u].push(v); adj[v].push(u); } const dist = new Array(n).fill(-1); dist[src] = 0; const q = [src]; for (let h = 0; h < q.length; h++) { const u = q[h]; for (const v of adj[u]) { if (dist[v] === -1) { dist[v] = dist[u] + 1; if (v === dst) return dist[v]; q.push(v); } } } return -1; }',
            python: 'class Solution:\n    def shortestPathBfs(self, n, edges, src, dst):\n        if src == dst: return 0\n        adj = [[] for _ in range(n)]\n        for u, v in edges:\n            adj[u].append(v); adj[v].append(u)\n        dist = [-1] * n\n        dist[src] = 0\n        q = [src]\n        for u in q:\n            for v in adj[u]:\n                if dist[v] == -1:\n                    dist[v] = dist[u] + 1\n                    if v == dst: return dist[v]\n                    q.append(v)\n        return -1'
        },
        testCases: [
            { args: [3, [[0, 1], [1, 2], [0, 2]], 0, 2], expected: 1, hidden: false, category: 'sample' },
            { args: [4, [[0, 1], [2, 3]], 0, 3], expected: -1, hidden: false, category: 'sample' },
            { args: [5, [[0, 1], [1, 2], [2, 3], [3, 4]], 0, 4], expected: 4, hidden: false, category: 'sample' },
            ...buildBfsShortestPathPrivateCases()
        ]
    },
    {
        order: 9,
        slug: 'sql-department-top-earners',
        title: 'SQL: Department Headcount & Max Salary',
        difficulty: 'medium',
        category: 'SQL',
        topicTags: ['sql', 'group-by', 'aggregation'],
        companies: [],
        points: 150,
        timeLimitMs: 2000,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given table `employees(id INTEGER, name TEXT, department TEXT, salary INTEGER)`, write a read-only SQL query returning `(department, headcount, max_salary)` ordered alphabetically by `department`.',
        inputFormat: 'Table: employees(id, name, department, salary)',
        outputFormat: 'Columns: department, headcount, max_salary sorted by department ASC.',
        constraints: 'Read-only SELECT/WITH query executed against an isolated disposable database.',
        sampleExplanation: 'Group employee rows by department to aggregate COUNT(*) and MAX(salary).',
        hints: ['Group by department and sort ascending by department name.'],
        editorial: { approach: 'SQL GROUP BY Aggregation', timeComplexity: 'O(N log N)', spaceComplexity: 'O(D)', summary: 'Aggregate department, COUNT(*), MAX(salary) grouped by department.' },
        sqlSchema: 'CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL, salary INTEGER NOT NULL);',
        languages: ['sql'],
        entryFunction: 'query',
        starterCode: {
            sql: '-- Write your read-only SQL query returning (department, headcount, max_salary)\nSELECT\n  -- TODO\nFROM employees\n;'
        },
        referenceSolution: {
            sql: 'SELECT department, COUNT(*) AS headcount, MAX(salary) AS max_salary FROM employees GROUP BY department ORDER BY department ASC;'
        },
        testCases: [
            { sqlSetup: "INSERT INTO employees VALUES (1,'Riya','Design',90000),(2,'Aman','Engineering',110000),(3,'Kiran','Engineering',130000);", expected: [['Design', 1, 90000], ['Engineering', 2, 130000]], hidden: false, category: 'sample' },
            { sqlSetup: "INSERT INTO employees VALUES (1,'Zoya','Sales',80000),(2,'Raj','Product',95000);", expected: [['Product', 1, 95000], ['Sales', 1, 80000]], hidden: false, category: 'sample' },
            { sqlSetup: "INSERT INTO employees VALUES (1,'Sam','AI',140000),(2,'Lee','AI',120000);", expected: [['AI', 2, 140000]], hidden: false, category: 'sample' },
            ...buildSqlSalaryTests()
        ]
    },
    {
        order: 10,
        slug: 'sql-student-placement-funnel',
        title: 'SQL: Campus Branch Offer Funnel',
        difficulty: 'hard',
        category: 'SQL',
        topicTags: ['sql', 'left-join', 'conditional-aggregation'],
        companies: [],
        points: 250,
        timeLimitMs: 2000,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given `sql_students(id, name, branch)` and `sql_applications(id, student_id, status)`, write a read-only SQL query returning `(branch, offers_count, total_students)` ordered by `offers_count DESC, branch ASC`.',
        inputFormat: 'Tables: sql_students(id, name, branch), sql_applications(id, student_id, status)',
        outputFormat: 'Columns: branch, offers_count, total_students sorted by offers_count DESC, branch ASC.',
        constraints: 'Include branches with 0 offers using LEFT JOIN and COUNT(DISTINCT sql_students.id).',
        sampleExplanation: 'COUNT(DISTINCT s.id) prevents multiplying student totals across multiple job applications.',
        hints: ['Use LEFT JOIN plus CASE WHEN status = \'offered\' and COUNT(DISTINCT s.id).'],
        editorial: { approach: 'LEFT JOIN + Conditional Aggregation', timeComplexity: 'O(N log N)', spaceComplexity: 'O(B)', summary: 'Join applications conditionally and count unique student IDs per branch.' },
        sqlSchema: 'CREATE TABLE sql_students (id INTEGER PRIMARY KEY, name TEXT, branch TEXT); CREATE TABLE sql_applications (id INTEGER PRIMARY KEY, student_id INTEGER, status TEXT);',
        languages: ['sql'],
        entryFunction: 'query',
        starterCode: {
            sql: '-- Write your read-only SQL query returning (branch, offers_count, total_students)\nSELECT s.branch\nFROM sql_students s\n;'
        },
        referenceSolution: {
            sql: "SELECT s.branch, COALESCE(SUM(CASE WHEN a.status = 'offered' THEN 1 ELSE 0 END), 0) AS offers_count, COUNT(DISTINCT s.id) AS total_students FROM sql_students s LEFT JOIN sql_applications a ON a.student_id = s.id GROUP BY s.branch ORDER BY offers_count DESC, s.branch ASC;"
        },
        testCases: [
            { sqlSetup: "INSERT INTO sql_students VALUES (1,'Ananya','CSE'),(2,'Rohan','CSE'),(3,'Neha','ECE'); INSERT INTO sql_applications VALUES (1,1,'offered'),(2,2,'applied');", expected: [['CSE', 1, 2], ['ECE', 0, 1]], hidden: false, category: 'sample' },
            { sqlSetup: "INSERT INTO sql_students VALUES (1,'K','IT'),(2,'L','AI'); INSERT INTO sql_applications VALUES (1,1,'offered'),(2,2,'offered'),(3,2,'offered');", expected: [['AI', 2, 1], ['IT', 1, 1]], hidden: false, category: 'sample' },
            { sqlSetup: "INSERT INTO sql_students VALUES (1,'M','ME'); INSERT INTO sql_applications VALUES (1,1,'rejected');", expected: [['ME', 0, 1]], hidden: false, category: 'sample' },
            ...buildSqlPlacementFunnelTests()
        ]
    },
    ...V6_EXPANDED_PROBLEMS
];

export const CANONICAL_CONTESTS = [
    {
        slug: 'maharashtra-backend-sprint',
        title: 'Maharashtra Backend Engineering Sprint',
        description: 'Timed coding challenge covering hash maps, intervals, and the 114-case sliding window rate limiter.',
        difficulty: 'intermediate',
        durationMinutes: 60,
        problemSlugs: ['two-sum-indices', 'merge-overlapping-intervals', 'sliding-window-rate-limiter']
    },
    {
        slug: 'dsa-fundamentals-cup',
        title: 'DSA Core Readiness Cup',
        description: 'Foundational problem set to benchmark accuracy across arrays, stacks, and SQL.',
        difficulty: 'beginner',
        durationMinutes: 45,
        problemSlugs: ['two-sum-indices', 'valid-parentheses-stack', 'sql-department-top-earners']
    },
    {
        slug: 'full-stack-sql-algorithms-challenge',
        title: 'Full-Stack Algorithms & SQL Championship',
        description: 'Advanced round combining dynamic programming, binary search, graphs, prefix sums, and relational analytics.',
        difficulty: 'advanced',
        durationMinutes: 90,
        problemSlugs: ['coin-change-min-ways', 'binary-search-rotated', 'graph-shortest-path-bfs', 'sql-student-placement-funnel']
    }
];
