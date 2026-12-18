function seededPrng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (1664525 * s + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function buildTwoSumHidden() {
    const rand = seededPrng(101);
    const cases = [
        { args: [[3, 3], 6], expected: [0, 1], hidden: true, category: 'duplicate', weight: 1, seed: 101 },
        { args: [[-10, -3, 4, 8, 12], 5], expected: [1, 3], hidden: true, category: 'negative', weight: 1, seed: 101 },
        { args: [[0, 0], 0], expected: [0, 1], hidden: true, category: 'boundary', weight: 1, seed: 101 },
        { args: [[1000000, -500000, 500000], 0], expected: [1, 2], hidden: true, category: 'large_numbers', weight: 2, seed: 101 },
        { args: [[9, 8, 7, 6, 5, 4, 3, 2, 1], 3], expected: [7, 8], hidden: true, category: 'reverse_sorted', weight: 1, seed: 101 },
        { args: [[-100, 200, -300, 400], 100], expected: [0, 1], hidden: true, category: 'edge', weight: 1, seed: 101 }
    ];
    const refTwoSum = (nums, target) => {
        const m = new Map();
        for (let i = 0; i < nums.length; i += 1) {
            if (m.has(target - nums[i])) return [m.get(target - nums[i]), i];
            m.set(nums[i], i);
        }
        return [];
    };
    for (let k = 0; k < 6; k += 1) {
        const len = 40 + k * 35;
        const nums = Array.from({ length: len }, (_, idx) => idx * idx + idx * 3 - 500);
        const i = Math.floor(rand() * (len - 2));
        const j = i + 1 + Math.floor(rand() * (len - i - 1));
        const target = nums[i] + nums[j];
        cases.push({
            args: [nums, target],
            expected: refTwoSum(nums, target),
            hidden: true,
            category: k >= 4 ? 'stress' : 'randomized',
            weight: k >= 4 ? 2 : 1,
            seed: 101 + k
        });
    }
    return cases;
}

function buildBracketsHidden() {
    const cases = [
        { args: [''], expected: true, hidden: true, category: 'empty', weight: 1, seed: 202 },
        { args: ['('], expected: false, hidden: true, category: 'boundary', weight: 1, seed: 202 },
        { args: [')('], expected: false, hidden: true, category: 'edge', weight: 1, seed: 202 },
        { args: ['({[]})'], expected: true, hidden: true, category: 'edge', weight: 1, seed: 202 },
        { args: ['([)]'], expected: false, hidden: true, category: 'adversarial', weight: 2, seed: 202 },
        { args: ['{[(())]}'], expected: true, hidden: true, category: 'nested', weight: 1, seed: 202 },
        { args: ['(((((('], expected: false, hidden: true, category: 'unclosed', weight: 1, seed: 202 },
        { args: ['}}}}'], expected: false, hidden: true, category: 'closing_only', weight: 1, seed: 202 },
        { args: ['()'.repeat(200)], expected: true, hidden: true, category: 'stress', weight: 2, seed: 202 },
        { args: ['('.repeat(150) + ')'.repeat(150)], expected: true, hidden: true, category: 'stress', weight: 2, seed: 202 },
        { args: ['('.repeat(120) + ']'.repeat(120)], expected: false, hidden: true, category: 'mismatch_stress', weight: 2, seed: 202 },
        { args: ['[{()()}({[]})]({}[({})])'], expected: true, hidden: true, category: 'complex', weight: 2, seed: 202 }
    ];
    return cases;
}

function buildMergeIntervalsHidden() {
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
    for (let k = 0; k < 4; k += 1) {
        const items = [];
        for (let j = 0; j < 35 + k * 25; j += 1) {
            const s = Math.floor(rand() * 200) - 50;
            items.push([s, s + Math.floor(rand() * 20)]);
        }
        rawInputs.push(items);
    }
    return rawInputs.map((arr, i) => ({
        args: [arr],
        expected: refMerge(arr),
        hidden: true,
        category: i === 0 ? 'empty' : (i >= 8 ? 'stress' : 'edge'),
        weight: i >= 8 ? 2 : 1,
        seed: 303 + i
    }));
}

function buildRateLimiterHidden() {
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
    for (let k = 0; k < 4; k += 1) {
        const ts = Array.from({ length: 60 + k * 40 }, (_, idx) => idx * 25);
        inputs.push([ts, 200, 4]);
    }
    return inputs.map((args, i) => ({
        args,
        expected: refLimiter(...args),
        hidden: true,
        category: i === 0 ? 'empty' : (i >= 8 ? 'stress' : 'boundary'),
        weight: i >= 8 ? 2 : 1,
        seed: 404 + i
    }));
}

function buildCoinChangeHidden() {
    const refCoin = (coins, amount) => {
        const dp = Array(amount + 1).fill(Infinity);
        dp[0] = 0;
        for (let a = 1; a <= amount; a += 1) {
            for (const c of coins) {
                if (a - c >= 0) dp[a] = Math.min(dp[a], dp[a - c] + 1);
            }
        }
        return dp[amount] === Infinity ? -1 : dp[amount];
    };
    const inputs = [
        [[1], 0],
        [[2], 3],
        [[1, 3, 4], 6],
        [[2, 5, 10, 1], 27],
        [[186, 419, 83, 408], 6249],
        [[5, 10], 3],
        [[7], 49],
        [[3, 7, 11], 21],
        [[1, 5, 10, 25], 99],
        [[2, 4, 6], 15],
        [[1, 2, 5], 100],
        [[9, 6, 5, 1], 11]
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

function buildRotatedSearchHidden() {
    const refSearch = (nums, target) => {
        let l = 0;
        let r = nums.length - 1;
        while (l <= r) {
            const m = Math.floor((l + r) / 2);
            if (nums[m] === target) return m;
            if (nums[l] <= nums[m]) {
                if (nums[l] <= target && target < nums[m]) r = m - 1;
                else l = m + 1;
            } else if (nums[m] < target && target <= nums[r]) {
                l = m + 1;
            } else {
                r = m - 1;
            }
        }
        return -1;
    };
    const inputs = [
        [[], 5],
        [[1], 1],
        [[1], 0],
        [[5, 1, 3], 3],
        [[5, 1, 3], 5],
        [[6, 7, 8, 1, 2, 3, 4, 5], 6],
        [[6, 7, 8, 1, 2, 3, 4, 5], 5],
        [[10, 20, 30, 40, 50], 30],
        [[-10, -5, 0, -30, -20], -20],
        [[3, 1], 1]
    ];
    const large = Array.from({ length: 500 }, (_, i) => ((i + 320) % 500) * 2);
    inputs.push([large, 640]);
    inputs.push([large, 641]);
    return inputs.map((args, i) => ({
        args,
        expected: refSearch(...args),
        hidden: true,
        category: i >= 10 ? 'stress' : 'binary_search',
        weight: i >= 10 ? 2 : 1,
        seed: 606 + i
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
        seed: 707 + idx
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
        seed: 808 + idx
    }));
}

const SEVEN_ALGO_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript', 'typescript'];

export const CANONICAL_PROBLEMS = [
    {
        slug: 'two-sum-indices',
        title: 'Two Sum Target Indices',
        difficulty: 'easy',
        category: 'Arrays & Hash Maps',
        topicTags: ['arrays', 'hash-map', 'two-pointers'],
        points: 100,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given an integer array `nums` and an integer `target`, return the zero-based indices `[i, j]` (`i < j`) of the two numbers that add up to `target`.',
        inputFormat: 'Function twoSum(nums: number[], target: number)',
        outputFormat: 'Array/List of two zero-based integer indices `[i, j]`.',
        constraints: '2 <= nums.length <= 10^4; -10^6 <= nums[i] <= 10^6; exactly one valid pair exists.',
        sampleExplanation: 'For nums=[2, 7, 11, 15], target=9, nums[0] + nums[1] = 2 + 7 = 9, so return [0, 1].',
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'twoSum',
        starterCode: {
            javascript: 'function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}',
            typescript: 'function twoSum(nums: number[], target: number): number[] {\n  const seen = new Map<number, number>();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need)!, i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}',
            python: 'def twoSum(nums, target):\n    seen = {}\n    for i, val in enumerate(nums):\n        need = target - val\n        if need in seen:\n            return [seen[need], i]\n        seen[val] = i\n    return []',
            c: '#include <stdio.h>\nint main(void) {\n    /* Read input from stdin and print [i,j] */\n    return 0;\n}',
            cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}',
            java: 'import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        // Solve twoSum from standard input\n    }\n}'
        },
        referenceSolution: {
            javascript: 'function twoSum(nums, target) { const m = new Map(); for (let i = 0; i < nums.length; i++) { const d = target - nums[i]; if (m.has(d)) return [m.get(d), i]; m.set(nums[i], i); } return []; }',
            typescript: 'function twoSum(nums: number[], target: number): number[] { const m = new Map<number, number>(); for (let i = 0; i < nums.length; i++) { const d = target - nums[i]; if (m.has(d)) return [m.get(d)!, i]; m.set(nums[i], i); } return []; }',
            python: 'def twoSum(nums, target):\n    m = {}\n    for i, v in enumerate(nums):\n        if target - v in m: return [m[target - v], i]\n        m[v] = i\n    return []'
        },
        testCases: [
            { args: [[2, 7, 11, 15], 9], expected: [0, 1], hidden: false, category: 'sample' },
            { args: [[3, 2, 4], 6], expected: [1, 2], hidden: false, category: 'sample' },
            { args: [[1, 5, 9], 10], expected: [0, 2], hidden: false, category: 'sample' },
            ...buildTwoSumHidden()
        ]
    },
    {
        slug: 'valid-parentheses-stack',
        title: 'Balanced Brackets Validator',
        difficulty: 'easy',
        category: 'Stacks & Strings',
        topicTags: ['stack', 'strings'],
        points: 100,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given a string `s` containing only `(`, `)`, `{`, `}`, `[`, `]`, return `true` if every opening bracket is closed in the correct LIFO order, otherwise `false`.',
        inputFormat: 'Function isValidBrackets(s: string)',
        outputFormat: 'Boolean indicating balanced nesting.',
        constraints: '0 <= s.length <= 10^4',
        sampleExplanation: '`()[]{}` closes every pair cleanly in order, while `(]` mismatches bracket types.',
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'isValidBrackets',
        starterCode: {
            javascript: 'function isValidBrackets(s) {\n  const pairs = { ")": "(", "}": "{", "]": "[" };\n  const stack = [];\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}',
            typescript: 'function isValidBrackets(s: string): boolean {\n  const pairs: Record<string, string> = { ")": "(", "}": "{", "]": "[" };\n  const stack: string[] = [];\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}',
            python: 'def isValidBrackets(s):\n    pairs = {")": "(", "}": "{", "]": "["}\n    stack = []\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return len(stack) == 0',
            c: '#include <stdio.h>\nint main(void) { return 0; }',
            cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }',
            java: 'public class Main { public static void main(String[] args) {} }'
        },
        referenceSolution: {
            javascript: 'function isValidBrackets(s) { const p = { ")": "(", "}": "{", "]": "[" }; const st = []; for (const c of s) { if (c in p) { if (st.pop() !== p[c]) return false; } else st.push(c); } return st.length === 0; }',
            python: 'def isValidBrackets(s):\n    p = {")": "(", "}": "{", "]": "["}\n    st = []\n    for c in s:\n        if c in p:\n            if not st or st.pop() != p[c]: return False\n        else: st.append(c)\n    return len(st) == 0'
        },
        testCases: [
            { args: ['()[]{}'], expected: true, hidden: false, category: 'sample' },
            { args: ['(]'], expected: false, hidden: false, category: 'sample' },
            { args: ['{[()]}'], expected: true, hidden: false, category: 'sample' },
            ...buildBracketsHidden()
        ]
    },
    {
        slug: 'merge-overlapping-intervals',
        title: 'Merge Overlapping Intervals',
        difficulty: 'medium',
        category: 'Sorting & Intervals',
        topicTags: ['sorting', 'intervals', 'greedy'],
        points: 150,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given an array of `[start, end]` intervals, merge all overlapping intervals and return the sorted non-overlapping intervals.',
        inputFormat: 'Function mergeIntervals(intervals: number[][])',
        outputFormat: 'Sorted 2D array of merged intervals.',
        constraints: '0 <= intervals.length <= 10^4',
        sampleExplanation: '[1,3] and [2,6] overlap at [2,3] and merge into [1,6].',
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'mergeIntervals',
        starterCode: {
            javascript: 'function mergeIntervals(intervals) {\n  if (!intervals.length) return [];\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const out = [[...sorted[0]]];\n  for (let i = 1; i < sorted.length; i++) {\n    const last = out[out.length - 1];\n    if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);\n    else out.push([...sorted[i]]);\n  }\n  return out;\n}',
            typescript: 'function mergeIntervals(intervals: number[][]): number[][] {\n  if (!intervals.length) return [];\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const out: number[][] = [[...sorted[0]]];\n  for (let i = 1; i < sorted.length; i++) {\n    const last = out[out.length - 1];\n    if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);\n    else out.push([...sorted[i]]);\n  }\n  return out;\n}',
            python: 'def mergeIntervals(intervals):\n    if not intervals:\n        return []\n    intervals = sorted(intervals, key=lambda x: x[0])\n    out = [list(intervals[0])]\n    for start, end in intervals[1:]:\n        if start <= out[-1][1]:\n            out[-1][1] = max(out[-1][1], end)\n        else:\n            out.append([start, end])\n    return out',
            c: '#include <stdio.h>\nint main(void) { return 0; }',
            cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }',
            java: 'public class Main { public static void main(String[] args) {} }'
        },
        referenceSolution: {
            javascript: 'function mergeIntervals(intervals) { if (!intervals.length) return []; const s = [...intervals].sort((a, b) => a[0] - b[0]); const out = [[...s[0]]]; for (let i = 1; i < s.length; i++) { const last = out[out.length - 1]; if (s[i][0] <= last[1]) last[1] = Math.max(last[1], s[i][1]); else out.push([...s[i]]); } return out; }',
            python: 'def mergeIntervals(intervals):\n    if not intervals: return []\n    s = sorted(intervals, key=lambda x: x[0])\n    out = [list(s[0])]\n    for a, b in s[1:]:\n        if a <= out[-1][1]: out[-1][1] = max(out[-1][1], b)\n        else: out.append([a, b])\n    return out'
        },
        testCases: [
            { args: [[[1, 3], [2, 6], [8, 10], [15, 18]]], expected: [[1, 6], [8, 10], [15, 18]], hidden: false, category: 'sample' },
            { args: [[[1, 4], [4, 5]]], expected: [[1, 5]], hidden: false, category: 'sample' },
            { args: [[[2, 3], [4, 5], [1, 10]]], expected: [[1, 10]], hidden: false, category: 'sample' },
            ...buildMergeIntervalsHidden()
        ]
    },
    {
        slug: 'sliding-window-rate-limiter',
        title: 'API Sliding Window Rate Limiter',
        difficulty: 'medium',
        category: 'System Design & Queues',
        topicTags: ['sliding-window', 'queue', 'system-design'],
        points: 200,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given sorted request timestamps (ms) `timestamps`, `windowMs`, and `limit`, return an array of booleans indicating whether each request is allowed (at most `limit` requests in `(t - windowMs, t]`).',
        inputFormat: 'Function evaluateRateLimits(timestamps: number[], windowMs: number, limit: number)',
        outputFormat: 'Boolean array matching `timestamps.length`.',
        constraints: '0 <= timestamps.length <= 5000; windowMs >= 1; limit >= 1',
        sampleExplanation: 'The third request at 300ms falls inside (300 - 1000, 300] which already accepted 100ms and 200ms.',
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'evaluateRateLimits',
        starterCode: {
            javascript: 'function evaluateRateLimits(timestamps, windowMs, limit) {\n  const accepted = [];\n  const result = [];\n  let head = 0;\n  for (const t of timestamps) {\n    while (head < accepted.length && accepted[head] <= t - windowMs) head++;\n    if (accepted.length - head < limit) {\n      accepted.push(t);\n      result.push(true);\n    } else {\n      result.push(false);\n    }\n  }\n  return result;\n}',
            typescript: 'function evaluateRateLimits(timestamps: number[], windowMs: number, limit: number): boolean[] {\n  const accepted: number[] = [];\n  const result: boolean[] = [];\n  let head = 0;\n  for (const t of timestamps) {\n    while (head < accepted.length && accepted[head] <= t - windowMs) head++;\n    if (accepted.length - head < limit) {\n      accepted.push(t);\n      result.push(true);\n    } else {\n      result.push(false);\n    }\n  }\n  return result;\n}',
            python: 'def evaluateRateLimits(timestamps, windowMs, limit):\n    accepted = []\n    result = []\n    head = 0\n    for t in timestamps:\n        while head < len(accepted) and accepted[head] <= t - windowMs:\n            head += 1\n        if len(accepted) - head < limit:\n            accepted.append(t)\n            result.append(True)\n        else:\n            result.append(False)\n    return result',
            c: '#include <stdio.h>\nint main(void) { return 0; }',
            cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }',
            java: 'public class Main { public static void main(String[] args) {} }'
        },
        referenceSolution: {
            javascript: 'function evaluateRateLimits(timestamps, windowMs, limit) { const a = []; const r = []; let h = 0; for (const t of timestamps) { while (h < a.length && a[h] <= t - windowMs) h++; if (a.length - h < limit) { a.push(t); r.push(true); } else r.push(false); } return r; }',
            python: 'def evaluateRateLimits(timestamps, windowMs, limit):\n    a, r, h = [], [], 0\n    for t in timestamps:\n        while h < len(a) and a[h] <= t - windowMs: h += 1\n        if len(a) - h < limit:\n            a.append(t); r.append(True)\n        else: r.append(False)\n    return r'
        },
        testCases: [
            { args: [[100, 200, 300, 1200], 1000, 2], expected: [true, true, false, true], hidden: false, category: 'sample' },
            { args: [[0, 500, 1000], 1000, 1], expected: [true, false, true], hidden: false, category: 'sample' },
            { args: [[10, 20], 100, 3], expected: [true, true], hidden: false, category: 'sample' },
            ...buildRateLimiterHidden()
        ]
    },
    {
        slug: 'coin-change-min-ways',
        title: 'Minimum Coins Change',
        difficulty: 'medium',
        category: 'Dynamic Programming',
        topicTags: ['dynamic-programming', 'greedy'],
        points: 200,
        timeLimitMs: 1800,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given coin denominations `coins` and a target `amount`, return the fewest number of coins needed to make up that amount, or `-1` if impossible.',
        inputFormat: 'Function minCoins(coins: number[], amount: number)',
        outputFormat: 'Minimum coin count integer or -1.',
        constraints: '1 <= coins.length <= 12; 0 <= amount <= 10^4',
        sampleExplanation: '11 = 5 + 5 + 1 takes 3 coins cleanly.',
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'minCoins',
        starterCode: {
            javascript: 'function minCoins(coins, amount) {\n  const dp = new Array(amount + 1).fill(Infinity);\n  dp[0] = 0;\n  for (let a = 1; a <= amount; a++) {\n    for (const c of coins) {\n      if (a - c >= 0) dp[a] = Math.min(dp[a], dp[a - c] + 1);\n    }\n  }\n  return dp[amount] === Infinity ? -1 : dp[amount];\n}',
            typescript: 'function minCoins(coins: number[], amount: number): number {\n  const dp: number[] = new Array(amount + 1).fill(Infinity);\n  dp[0] = 0;\n  for (let a = 1; a <= amount; a++) {\n    for (const c of coins) {\n      if (a - c >= 0) dp[a] = Math.min(dp[a], dp[a - c] + 1);\n    }\n  }\n  return dp[amount] === Infinity ? -1 : dp[amount];\n}',
            python: 'def minCoins(coins, amount):\n    dp = [amount + 1] * (amount + 1)\n    dp[0] = 0\n    for a in range(1, amount + 1):\n        for c in coins:\n            if a - c >= 0:\n                dp[a] = min(dp[a], dp[a - c] + 1)\n    return -1 if dp[amount] > amount else dp[amount]',
            c: '#include <stdio.h>\nint main(void) { return 0; }',
            cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }',
            java: 'public class Main { public static void main(String[] args) {} }'
        },
        referenceSolution: {
            javascript: 'function minCoins(coins, amount) { const dp = new Array(amount + 1).fill(Infinity); dp[0] = 0; for (let a = 1; a <= amount; a++) { for (const c of coins) if (a - c >= 0) dp[a] = Math.min(dp[a], dp[a - c] + 1); } return dp[amount] === Infinity ? -1 : dp[amount]; }',
            python: 'def minCoins(coins, amount):\n    dp = [amount + 1] * (amount + 1)\n    dp[0] = 0\n    for a in range(1, amount + 1):\n        for c in coins:\n            if a - c >= 0 and dp[a - c] + 1 < dp[a]: dp[a] = dp[a - c] + 1\n    return -1 if dp[amount] > amount else dp[amount]'
        },
        testCases: [
            { args: [[1, 2, 5], 11], expected: 3, hidden: false, category: 'sample' },
            { args: [[2], 3], expected: -1, hidden: false, category: 'sample' },
            { args: [[1, 5, 10], 12], expected: 3, hidden: false, category: 'sample' },
            ...buildCoinChangeHidden()
        ]
    },
    {
        slug: 'binary-search-rotated',
        title: 'Search in Rotated Sorted Array',
        difficulty: 'hard',
        category: 'Binary Search',
        topicTags: ['arrays', 'binary-search', 'divide-and-conquer'],
        points: 250,
        timeLimitMs: 1500,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given a strictly increasing integer array rotated at an unknown pivot `nums` and an integer `target`, return the index of `target` in O(log n) time, or `-1` if absent.',
        inputFormat: 'Function searchRotated(nums: number[], target: number)',
        outputFormat: 'Zero-based index integer or -1.',
        constraints: '0 <= nums.length <= 10^4; all values unique',
        sampleExplanation: 'Target 0 lies at index 4 in [4,5,6,7,0,1,2].',
        languages: SEVEN_ALGO_LANGUAGES,
        entryFunction: 'searchRotated',
        starterCode: {
            javascript: 'function searchRotated(nums, target) {\n  let l = 0, r = nums.length - 1;\n  while (l <= r) {\n    const m = Math.floor((l + r) / 2);\n    if (nums[m] === target) return m;\n    if (nums[l] <= nums[m]) {\n      if (nums[l] <= target && target < nums[m]) r = m - 1;\n      else l = m + 1;\n    } else {\n      if (nums[m] < target && target <= nums[r]) l = m + 1;\n      else r = m - 1;\n    }\n  }\n  return -1;\n}',
            typescript: 'function searchRotated(nums: number[], target: number): number {\n  let l = 0, r = nums.length - 1;\n  while (l <= r) {\n    const m = Math.floor((l + r) / 2);\n    if (nums[m] === target) return m;\n    if (nums[l] <= nums[m]) {\n      if (nums[l] <= target && target < nums[m]) r = m - 1;\n      else l = m + 1;\n    } else {\n      if (nums[m] < target && target <= nums[r]) l = m + 1;\n      else r = m - 1;\n    }\n  }\n  return -1;\n}',
            python: 'def searchRotated(nums, target):\n    l, r = 0, len(nums) - 1\n    while l <= r:\n        m = (l + r) // 2\n        if nums[m] == target:\n            return m\n        if nums[l] <= nums[m]:\n            if nums[l] <= target < nums[m]:\n                r = m - 1\n            else:\n                l = m + 1\n        else:\n            if nums[m] < target <= nums[r]:\n                l = m + 1\n            else:\n                r = m - 1\n    return -1',
            c: '#include <stdio.h>\nint main(void) { return 0; }',
            cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }',
            java: 'public class Main { public static void main(String[] args) {} }'
        },
        referenceSolution: {
            javascript: 'function searchRotated(nums, target) { let l = 0, r = nums.length - 1; while (l <= r) { const m = (l + r) >> 1; if (nums[m] === target) return m; if (nums[l] <= nums[m]) { if (nums[l] <= target && target < nums[m]) r = m - 1; else l = m + 1; } else if (nums[m] < target && target <= nums[r]) l = m + 1; else r = m - 1; } return -1; }',
            python: 'def searchRotated(nums, target):\n    l, r = 0, len(nums) - 1\n    while l <= r:\n        m = (l + r) // 2\n        if nums[m] == target: return m\n        if nums[l] <= nums[m]:\n            if nums[l] <= target < nums[m]: r = m - 1\n            else: l = m + 1\n        elif nums[m] < target <= nums[r]: l = m + 1\n        else: r = m - 1\n    return -1'
        },
        testCases: [
            { args: [[4, 5, 6, 7, 0, 1, 2], 0], expected: 4, hidden: false, category: 'sample' },
            { args: [[4, 5, 6, 7, 0, 1, 2], 3], expected: -1, hidden: false, category: 'sample' },
            { args: [[7, 8, 1, 2, 3, 4], 8], expected: 1, hidden: false, category: 'sample' },
            ...buildRotatedSearchHidden()
        ]
    },
    {
        slug: 'sql-department-top-earners',
        title: 'SQL: Department Headcount & Max Salary',
        difficulty: 'medium',
        category: 'SQL',
        topicTags: ['sql', 'group-by', 'aggregation'],
        points: 150,
        timeLimitMs: 2000,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given table `employees(id INTEGER, name TEXT, department TEXT, salary INTEGER)`, write a read-only SQL SELECT query returning `(department, headcount, max_salary)` ordered alphabetically by `department`.',
        inputFormat: 'Table: employees(id, name, department, salary)',
        outputFormat: 'Columns: department, headcount, max_salary sorted by department ASC.',
        constraints: 'Read-only SELECT/WITH query executed against an isolated disposable in-memory SQLite database.',
        sampleExplanation: 'Engineering has 2 employees with max salary 130000; Design has 1 with max salary 90000.',
        sqlSchema: 'CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL, salary INTEGER NOT NULL);',
        languages: ['sql'],
        entryFunction: 'query',
        starterCode: {
            sql: 'SELECT department, COUNT(*) AS headcount, MAX(salary) AS max_salary\nFROM employees\nGROUP BY department\nORDER BY department ASC;'
        },
        referenceSolution: {
            sql: 'SELECT department, COUNT(*) AS headcount, MAX(salary) AS max_salary FROM employees GROUP BY department ORDER BY department ASC;'
        },
        testCases: [
            {
                sqlSetup: "INSERT INTO employees VALUES (1,'Riya','Design',90000),(2,'Aman','Engineering',110000),(3,'Kiran','Engineering',130000);",
                expected: [['Design', 1, 90000], ['Engineering', 2, 130000]],
                hidden: false,
                category: 'sample'
            },
            {
                sqlSetup: "INSERT INTO employees VALUES (1,'Zoya','Sales',80000),(2,'Raj','Product',95000);",
                expected: [['Product', 1, 95000], ['Sales', 1, 80000]],
                hidden: false,
                category: 'sample'
            },
            {
                sqlSetup: "INSERT INTO employees VALUES (1,'Sam','AI',140000),(2,'Lee','AI',120000);",
                expected: [['AI', 2, 140000]],
                hidden: false,
                category: 'sample'
            },
            ...buildSqlSalaryTests()
        ]
    },
    {
        slug: 'sql-student-placement-funnel',
        title: 'SQL: Campus Branch Offer Funnel',
        difficulty: 'hard',
        category: 'SQL',
        topicTags: ['sql', 'left-join', 'conditional-aggregation'],
        points: 250,
        timeLimitMs: 2000,
        memoryLimitMb: 64,
        checkerMode: 'exact',
        description: 'Given `sql_students(id, name, branch)` and `sql_applications(id, student_id, status)`, write a query returning `(branch, offers_count, total_students)` ordered by `offers_count DESC, branch ASC`.',
        inputFormat: 'Tables: sql_students(id, name, branch), sql_applications(id, student_id, status)',
        outputFormat: 'Columns: branch, offers_count, total_students sorted by offers_count DESC, branch ASC.',
        constraints: 'Include branches with 0 offers cleanly using LEFT JOIN and COUNT(DISTINCT sql_students.id).',
        sampleExplanation: 'COUNT(DISTINCT s.id) prevents multiplying student headcounts across multiple offers.',
        sqlSchema: 'CREATE TABLE sql_students (id INTEGER PRIMARY KEY, name TEXT, branch TEXT); CREATE TABLE sql_applications (id INTEGER PRIMARY KEY, student_id INTEGER, status TEXT);',
        languages: ['sql'],
        entryFunction: 'query',
        starterCode: {
            sql: "SELECT s.branch,\n       COALESCE(SUM(CASE WHEN a.status = 'offered' THEN 1 ELSE 0 END), 0) AS offers_count,\n       COUNT(DISTINCT s.id) AS total_students\nFROM sql_students s\nLEFT JOIN sql_applications a ON a.student_id = s.id\nGROUP BY s.branch\nORDER BY offers_count DESC, s.branch ASC;"
        },
        referenceSolution: {
            sql: "SELECT s.branch, COALESCE(SUM(CASE WHEN a.status = 'offered' THEN 1 ELSE 0 END), 0) AS offers_count, COUNT(DISTINCT s.id) AS total_students FROM sql_students s LEFT JOIN sql_applications a ON a.student_id = s.id GROUP BY s.branch ORDER BY offers_count DESC, s.branch ASC;"
        },
        testCases: [
            {
                sqlSetup: "INSERT INTO sql_students VALUES (1,'Ananya','CSE'),(2,'Rohan','CSE'),(3,'Neha','ECE'); INSERT INTO sql_applications VALUES (1,1,'offered'),(2,2,'applied');",
                expected: [['CSE', 1, 2], ['ECE', 0, 1]],
                hidden: false,
                category: 'sample'
            },
            {
                sqlSetup: "INSERT INTO sql_students VALUES (1,'K','IT'),(2,'L','AI'); INSERT INTO sql_applications VALUES (1,1,'offered'),(2,2,'offered'),(3,2,'offered');",
                expected: [['AI', 2, 1], ['IT', 1, 1]],
                hidden: false,
                category: 'sample'
            },
            {
                sqlSetup: "INSERT INTO sql_students VALUES (1,'M','ME'); INSERT INTO sql_applications VALUES (1,1,'rejected');",
                expected: [['ME', 0, 1]],
                hidden: false,
                category: 'sample'
            },
            ...buildSqlPlacementFunnelTests()
        ]
    }
];

export const CANONICAL_CONTESTS = [
    {
        slug: 'maharashtra-backend-sprint',
        title: 'Maharashtra Backend Engineering Sprint',
        description: 'Timed coding challenge covering hash maps, bracket parsers, intervals, and rate-limiter architecture.',
        difficulty: 'intermediate',
        durationMinutes: 60,
        problemSlugs: ['two-sum-indices', 'merge-overlapping-intervals', 'sliding-window-rate-limiter']
    },
    {
        slug: 'dsa-fundamentals-cup',
        title: 'DSA Core Readiness Cup',
        description: 'Foundational problem set to benchmark speed and hidden test-case accuracy.',
        difficulty: 'beginner',
        durationMinutes: 45,
        problemSlugs: ['two-sum-indices', 'valid-parentheses-stack', 'sql-department-top-earners']
    },
    {
        slug: 'full-stack-sql-algorithms-challenge',
        title: 'Full-Stack Algorithms & SQL Championship',
        description: 'Advanced timed round combining dynamic programming, binary search, and relational analytics.',
        difficulty: 'advanced',
        durationMinutes: 90,
        problemSlugs: ['coin-change-min-ways', 'binary-search-rotated', 'sql-student-placement-funnel']
    }
];
