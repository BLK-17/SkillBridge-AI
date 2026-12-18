import { extractKeyEntities } from './contextManager.js';

const CLASSIFIER_OUTPUT_REGEX = /^(?:user|agent|assistant)\s+safety\s*:\s*(?:safe|unsafe)\b/i;
const GUARDRAIL_MODEL_REGEX = /(?:content[-_ ]?safety|moderation|guardrail)/i;
const PLACEHOLDER_ONLY_REGEX = /^(?:todo|n\/a|none|null|undefined|\[object object\]|\.{3,}|placeholder)$/i;
const FLUFF_OPENING_REGEX = /^(?:great question|sure|absolutely|of course|certainly|happy to help)[!.,:\s]*/i;
const ACTIONABLE_TERMS_REGEX = /\b(?:focus|practice|build|review|complete|start|open|improve|implement|learn|next|action|step|recommend|prioritize|target|roadmap|project|assessment|interview|resume|verify|test|fix|add|refactor|study|prepare|apply)\b/gi;

export function parseStructuredJson(rawContent) {
    let cleaned = String(rawContent || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

    if (!cleaned) {
        return { ok: false, parsed: null, error: 'Empty JSON content' };
    }

    const firstObj = cleaned.indexOf('{');
    const lastObj = cleaned.lastIndexOf('}');
    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');

    if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
        cleaned = cleaned.slice(firstObj, lastObj + 1);
    } else if (firstArr !== -1 && lastArr > firstArr) {
        cleaned = cleaned.slice(firstArr, lastArr + 1);
    }

    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');

    try {
        const parsed = JSON.parse(cleaned);
        return { ok: true, parsed, error: null };
    } catch (error) {
        return { ok: false, parsed: null, error: error.message };
    }
}

function matchesSchemaType(value, expectedType) {
    const type = String(expectedType || '').toLowerCase();
    if (!type) return true;
    if (type === 'array') return Array.isArray(value);
    if (type === 'object') return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    if (type === 'integer') return Number.isInteger(value);
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
    if (type === 'string') return typeof value === 'string';
    if (type === 'boolean') return typeof value === 'boolean';
    return true;
}

function collectGroundedTerms(expected = {}) {
    const terms = new Set();

    if (Array.isArray(expected.groundedTerms)) {
        for (const t of expected.groundedTerms) {
            const clean = String(t || '').trim();
            if (clean.length >= 2) terms.add(clean);
        }
    }

    if (expected.context && typeof expected.context === 'object') {
        const entities = extractKeyEntities(expected.context);
        if (entities.targetRole) terms.add(String(entities.targetRole));
        if (entities.nextFocus) terms.add(String(entities.nextFocus));
        if (entities.jobTitle) terms.add(String(entities.jobTitle));
        for (const s of entities.skills) {
            if (s.name) terms.add(String(s.name));
        }
        for (const g of entities.skillGaps) {
            if (g.name) terms.add(String(g.name));
        }
    } else if (typeof expected.context === 'string' && expected.context.trim()) {
        const matches = expected.context.match(/\b[A-Za-z][A-Za-z0-9.+#/-]{2,}\b/g) || [];
        for (const token of matches.slice(0, 12)) {
            if (!['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your'].includes(token.toLowerCase())) {
                terms.add(token);
            }
        }
    }

    return [...terms];
}

export function evaluateAiResponse(response, expected = {}) {
    const content = typeof response === 'string'
        ? response.trim()
        : String(response?.content ?? response?.answer ?? '').trim();
    const modelName = typeof response === 'object' && response ? String(response.model || '') : '';
    const jsonExpected = Boolean(expected.jsonMode || expected.schema || (Array.isArray(expected.requiredKeys) && expected.requiredKeys.length));
    const maxLength = Number(expected.maxLength) || 200000;
    const minLength = Number(expected.minLength) || (jsonExpected ? 2 : 12);
    const issues = [];
    const suggestions = [];

    // 1. Non-empty & non-classifier check (25 pts)
    const isClassifierOutput = CLASSIFIER_OUTPUT_REGEX.test(content) || GUARDRAIL_MODEL_REGEX.test(modelName);
    const isPlaceholderOnly = PLACEHOLDER_ONLY_REGEX.test(content);
    const isTooLong = content.length > maxLength;
    const isTooShort = content.length < minLength;
    const nonEmptyPassed = content.length > 0 && !isPlaceholderOnly && !isTooLong;
    const nonClassifierPassed = !isClassifierOutput;

    let nonEmptyScore = 0;
    if (!content) {
        issues.push('Response is empty.');
        suggestions.push('Retry generation or trigger provider failover.');
    } else if (isClassifierOutput) {
        issues.push('Provider returned a safety-classifier label instead of an assistant answer.');
        suggestions.push('Fail over to a conversational model.');
    } else if (isPlaceholderOnly) {
        issues.push('Response contains only placeholder text.');
    } else if (isTooLong) {
        issues.push('Response exceeds maximum permitted length.');
    } else if (isTooShort) {
        nonEmptyScore = 12;
        issues.push(`Response is shorter than expected (${content.length} chars).`);
    } else {
        nonEmptyScore = 25;
    }

    // 2. JSON / Schema conformity check (25 pts)
    let jsonScore = 0;
    let jsonValid = true;
    let schemaPassed = true;
    let parsedJson = null;
    const missingKeys = [];
    const typeMismatches = [];

    if (jsonExpected) {
        const parsedResult = parseStructuredJson(content);
        if (!parsedResult.ok || !parsedResult.parsed || typeof parsedResult.parsed !== 'object') {
            jsonValid = false;
            schemaPassed = false;
            jsonScore = 0;
            issues.push('Expected valid JSON object/array, but parsing failed.');
            suggestions.push('Enforce jsonMode or route to structured_json task model.');
        } else {
            parsedJson = parsedResult.parsed;
            const requiredKeys = [
                ...(Array.isArray(expected.requiredKeys) ? expected.requiredKeys : []),
                ...(Array.isArray(expected.schema?.required) ? expected.schema.required : [])
            ];
            for (const key of requiredKeys) {
                if (!(key in parsedJson) || parsedJson[key] === undefined || parsedJson[key] === null || parsedJson[key] === '') {
                    missingKeys.push(key);
                }
            }

            if (expected.schema?.properties && typeof expected.schema.properties === 'object') {
                for (const [prop, spec] of Object.entries(expected.schema.properties)) {
                    if (prop in parsedJson && parsedJson[prop] !== null && parsedJson[prop] !== undefined && spec?.type) {
                        if (!matchesSchemaType(parsedJson[prop], spec.type)) {
                            typeMismatches.push(`${prop} (expected ${spec.type})`);
                        }
                    }
                }
            }

            schemaPassed = missingKeys.length === 0 && typeMismatches.length === 0;
            if (!schemaPassed) {
                if (missingKeys.length) issues.push(`Missing required JSON keys: ${missingKeys.join(', ')}.`);
                if (typeMismatches.length) issues.push(`JSON schema type mismatches: ${typeMismatches.join(', ')}.`);
                jsonScore = Math.max(8, 25 - (missingKeys.length * 6) - (typeMismatches.length * 5));
            } else {
                jsonScore = 25;
            }
        }
    } else if (nonEmptyPassed && nonClassifierPassed) {
        // Non-JSON responses get schema baseline credit unless unexpectedly polluted with raw JSON error blobs
        jsonScore = /^\{.*"error"\s*:/.test(content) ? 5 : 25;
    }

    // 3. Grounding check (25 pts)
    const groundedTerms = collectGroundedTerms(expected);
    const lowerContent = content.toLowerCase();
    const matchedTerms = groundedTerms.filter((term) => lowerContent.includes(term.toLowerCase()));
    const coverage = groundedTerms.length > 0 ? matchedTerms.length / groundedTerms.length : 1;

    const hasHallucinationMarker = /\b(?:lorem ipsum|\[insert |as an ai language model,? i (?:don't|do not) have access)\b/i.test(content);
    const statesInsufficientData = /don't have enough skillbridge|insufficient.*data|not enough.*data/i.test(content);

    let groundingScore = 0;
    let groundingPassed = true;

    if (!nonEmptyPassed || !nonClassifierPassed) {
        groundingScore = 0;
        groundingPassed = false;
    } else if (hasHallucinationMarker) {
        groundingScore = 6;
        groundingPassed = false;
        issues.push('Response contains boilerplate refusal or ungrounded placeholder phrasing.');
    } else if (groundedTerms.length === 0) {
        groundingScore = 22;
    } else if (statesInsufficientData && coverage === 0) {
        groundingScore = 20;
    } else {
        groundingScore = Math.round(coverage >= 0.4 ? 25 : Math.max(6, coverage * 50));
        if (coverage === 0) {
            groundingPassed = false;
            issues.push('Response does not reference any supplied SkillBridge context entities.');
            suggestions.push('Include grounded context skills or target role in prompt.');
        } else if (coverage < 0.25) {
            suggestions.push('Increase grounding coverage of supplied skills and target role.');
        }
    }

    // 4. Actionable structure & clarity check (25 pts)
    const words = content ? content.split(/\s+/).filter(Boolean) : [];
    const wordCount = words.length;
    const hasBulletsOrSteps = /(?:^|\n)\s*(?:[-*]|\d+[.)]|#{1,3}\s|```)/m.test(content)
        || /\b(?:ANSWER|WHY|NEXT ACTION|ACTION|EVIDENCE)\b/.test(content);
    const actionMatches = content.match(ACTIONABLE_TERMS_REGEX) || [];
    const hasActionableGuidance = actionMatches.length > 0
        || (parsedJson && ['action', 'actions', 'nextSteps', 'recommendations', 'steps', 'feedback', 'weakSkills', 'questions']
            .some((k) => k in parsedJson));
    const hasFluffOpening = FLUFF_OPENING_REGEX.test(content);

    let structureScore = 0;
    if (!nonEmptyPassed || !nonClassifierPassed) {
        structureScore = 0;
    } else if (jsonExpected && jsonValid) {
        const keyCount = Array.isArray(parsedJson) ? parsedJson.length : Object.keys(parsedJson || {}).length;
        structureScore = keyCount >= 2 ? 25 : (keyCount === 1 ? 18 : 8);
    } else {
        if (wordCount >= 12) structureScore += 10;
        else if (wordCount >= 5) structureScore += 6;
        else structureScore += 2;

        if (hasBulletsOrSteps) structureScore += 8;
        else if (content.includes('\n') || /[.!?]\s+[A-Z]/.test(content)) structureScore += 5;

        if (hasActionableGuidance) structureScore += 7;
        else if (expected.requireActionable !== true) structureScore += 3;

        if (hasFluffOpening) {
            structureScore = Math.max(0, structureScore - 3);
            suggestions.push('Start directly with the answer instead of conversational filler.');
        }

        if (expected.taskType === 'code' && /```[\s\S]+```|`[^`]+`/.test(content)) {
            structureScore = Math.min(25, structureScore + 3);
        }
    }

    structureScore = Math.min(25, Math.max(0, structureScore));
    const actionablePassed = structureScore >= 12;

    // Aggregate 0..100
    let totalScore = nonEmptyScore + jsonScore + groundingScore + structureScore;
    if (!nonEmptyPassed || !nonClassifierPassed) {
        totalScore = Math.min(totalScore, 15);
    } else if (jsonExpected && !jsonValid) {
        totalScore = Math.min(totalScore, 30);
    }
    totalScore = Math.max(0, Math.min(100, Math.round(totalScore)));

    const confidence = Number((totalScore / 100).toFixed(2));
    const grade = totalScore >= 85 ? 'A' : totalScore >= 70 ? 'B' : totalScore >= 50 ? 'C' : 'D';
    const isUsable = nonEmptyPassed && nonClassifierPassed && (!jsonExpected || jsonValid);
    const minScore = Number.isFinite(Number(expected.minScore)) ? Number(expected.minScore) : 60;
    const passed = isUsable && schemaPassed && totalScore >= minScore;

    return {
        score: totalScore,
        confidence,
        grade,
        passed,
        isUsable,
        checks: {
            nonEmpty: {
                passed: nonEmptyPassed,
                score: nonEmptyScore,
                max: 25,
                length: content.length
            },
            nonClassifier: {
                passed: nonClassifierPassed
            },
            jsonSchema: {
                applicable: jsonExpected,
                passed: !jsonExpected || (jsonValid && schemaPassed),
                jsonValid,
                score: jsonScore,
                max: 25,
                ...(parsedJson !== null ? { parsed: parsedJson } : {}),
                missingKeys,
                typeMismatches
            },
            grounding: {
                passed: groundingPassed,
                score: groundingScore,
                max: 25,
                matchedTerms,
                expectedTermsCount: groundedTerms.length,
                coverage: Number(coverage.toFixed(2))
            },
            actionableStructure: {
                passed: actionablePassed,
                score: structureScore,
                max: 25,
                hasBulletsOrSteps,
                hasActionableGuidance,
                wordCount
            }
        },
        issues,
        suggestions
    };
}
