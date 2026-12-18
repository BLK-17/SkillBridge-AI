export const CANONICAL_PROBLEMS = [
    {
        slug: 'two-sum-indices',
        title: 'Two Sum Target Indices',
        difficulty: 'easy',
        category: 'Arrays & Hash Maps',
        points: 100,
        description: 'Given an integer array `nums` and an integer `target`, return the zero-based indices `[i, j]` (`i < j`) of the two numbers that add up to `target`.',
        constraints: '2 <= nums.length <= 10^4; exactly one valid pair exists.',
        languages: ['javascript', 'python'],
        entryFunction: 'twoSum',
        starterCode: {
            javascript: 'function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}',
            python: 'def twoSum(nums, target):\n    seen = {}\n    for i, val in enumerate(nums):\n        need = target - val\n        if need in seen:\n            return [seen[need], i]\n        seen[val] = i\n    return []'
        },
        testCases: [
            { args: [[2, 7, 11, 15], 9], expected: [0, 1], hidden: false },
            { args: [[3, 2, 4], 6], expected: [1, 2], hidden: false },
            { args: [[3, 3], 6], expected: [0, 1], hidden: true }
        ]
    },
    {
        slug: 'valid-parentheses-stack',
        title: 'Balanced Brackets Validator',
        difficulty: 'easy',
        category: 'Stacks & Strings',
        points: 100,
        description: 'Given a string `s` containing only `(`, `)`, `{`, `}`, `[`, `]`, return `true` if every opening bracket is closed in the correct order, otherwise `false`.',
        constraints: '1 <= s.length <= 10^4',
        languages: ['javascript', 'python'],
        entryFunction: 'isValidBrackets',
        starterCode: {
            javascript: 'function isValidBrackets(s) {\n  const pairs = { ")": "(", "}": "{", "]": "[" };\n  const stack = [];\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}',
            python: 'def isValidBrackets(s):\n    pairs = {")": "(", "}": "{", "]": "["}\n    stack = []\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return len(stack) == 0'
        },
        testCases: [
            { args: ['()[]{}'], expected: true, hidden: false },
            { args: ['(]'], expected: false, hidden: false },
            { args: ['({[]})'], expected: true, hidden: true }
        ]
    },
    {
        slug: 'merge-overlapping-intervals',
        title: 'Merge Overlapping Intervals',
        difficulty: 'medium',
        category: 'Sorting & Intervals',
        points: 150,
        description: 'Given an array of `[start, end]` intervals, merge all overlapping intervals and return the sorted non-overlapping intervals.',
        constraints: '1 <= intervals.length <= 10^4',
        languages: ['javascript', 'python'],
        entryFunction: 'mergeIntervals',
        starterCode: {
            javascript: 'function mergeIntervals(intervals) {\n  if (!intervals.length) return [];\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const out = [[...sorted[0]]];\n  for (let i = 1; i < sorted.length; i++) {\n    const last = out[out.length - 1];\n    if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);\n    else out.push([...sorted[i]]);\n  }\n  return out;\n}',
            python: 'def mergeIntervals(intervals):\n    if not intervals:\n        return []\n    intervals = sorted(intervals, key=lambda x: x[0])\n    out = [list(intervals[0])]\n    for start, end in intervals[1:]:\n        if start <= out[-1][1]:\n            out[-1][1] = max(out[-1][1], end)\n        else:\n            out.append([start, end])\n    return out'
        },
        testCases: [
            { args: [[[1, 3], [2, 6], [8, 10], [15, 18]]], expected: [[1, 6], [8, 10], [15, 18]], hidden: false },
            { args: [[[1, 4], [4, 5]]], expected: [[1, 5]], hidden: false },
            { args: [[[6, 8], [1, 4], [2, 5]]], expected: [[1, 5], [6, 8]], hidden: true }
        ]
    },
    {
        slug: 'sliding-window-rate-limiter',
        title: 'API Sliding Window Rate Limiter',
        difficulty: 'medium',
        category: 'System Design & Queues',
        points: 200,
        description: 'Given sorted request timestamps (ms) `timestamps`, `windowMs`, and `limit`, return an array of booleans indicating whether each request is allowed (at most `limit` requests in `(t - windowMs, t]`).',
        constraints: '1 <= timestamps.length <= 5000',
        languages: ['javascript', 'python'],
        entryFunction: 'evaluateRateLimits',
        starterCode: {
            javascript: 'function evaluateRateLimits(timestamps, windowMs, limit) {\n  const accepted = [];\n  const result = [];\n  let head = 0;\n  for (const t of timestamps) {\n    while (head < accepted.length && accepted[head] <= t - windowMs) head++;\n    if (accepted.length - head < limit) {\n      accepted.push(t);\n      result.push(true);\n    } else {\n      result.push(false);\n    }\n  }\n  return result;\n}',
            python: 'def evaluateRateLimits(timestamps, windowMs, limit):\n    accepted = []\n    result = []\n    head = 0\n    for t in timestamps:\n        while head < len(accepted) and accepted[head] <= t - windowMs:\n            head += 1\n        if len(accepted) - head < limit:\n            accepted.append(t)\n            result.append(True)\n        else:\n            result.append(False)\n    return result'
        },
        testCases: [
            { args: [[100, 200, 300, 1200], 1000, 2], expected: [true, true, false, true], hidden: false },
            { args: [[10, 20, 30], 100, 1], expected: [true, false, false], hidden: true }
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
        description: 'Foundational problem set to benchmark speed and test-case accuracy.',
        difficulty: 'beginner',
        durationMinutes: 45,
        problemSlugs: ['two-sum-indices', 'valid-parentheses-stack']
    }
];
