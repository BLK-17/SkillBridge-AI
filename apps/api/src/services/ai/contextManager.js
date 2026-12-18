/**
 * Context Manager & Token Budget Optimizer
 * - ~4 chars/token estimation
 * - Sliding-window conversation compression
 * - Grounded context compaction preserving key SkillBridge entities
 */

const CHARS_PER_TOKEN = 4;

export function estimateTokens(input) {
    if (input === null || input === undefined) return 0;
    if (typeof input === 'string') {
        const trimmed = input.trim();
        return trimmed ? Math.ceil(trimmed.length / CHARS_PER_TOKEN) : 0;
    }
    try {
        const serialized = JSON.stringify(input);
        return serialized ? Math.ceil(serialized.length / CHARS_PER_TOKEN) : 0;
    } catch {
        const str = String(input);
        return str ? Math.ceil(str.length / CHARS_PER_TOKEN) : 0;
    }
}

function truncateToTokens(text, maxTokens) {
    const str = String(text || '').trim();
    if (!str || maxTokens <= 0) return '';
    const maxChars = Math.max(12, maxTokens * CHARS_PER_TOKEN);
    if (str.length <= maxChars) return str;
    return `${str.slice(0, Math.max(4, maxChars - 3)).trimEnd()}...`;
}

function normalizeMessage(msg) {
    if (!msg) return null;
    if (typeof msg === 'string') {
        const content = msg.trim();
        return content ? { role: 'user', content } : null;
    }
    const roleRaw = String(msg.role || 'user').trim().toLowerCase();
    const role = ['system', 'user', 'assistant'].includes(roleRaw) ? roleRaw : 'user';
    const content = typeof msg.content === 'string'
        ? msg.content.trim()
        : JSON.stringify(msg.content ?? '');
    if (!content) return null;
    return { role, content };
}

export function extractKeyEntities(context = {}, messages = []) {
    const live = context?.livePlatformData && typeof context.livePlatformData === 'object'
        ? context.livePlatformData
        : (context && typeof context === 'object' ? context : {});

    const student = live.student && typeof live.student === 'object' ? live.student : {};
    const targetRole = student.targetRole || student.target_role || live.targetRole || context?.targetRole || null;

    const rawSkills = Array.isArray(live.skills) ? live.skills : (Array.isArray(context?.skills) ? context.skills : []);
    const skills = rawSkills
        .map((skill) => {
            if (typeof skill === 'string') return { name: skill };
            const name = skill?.name || skill?.skillName || skill?.skill_name;
            if (!name) return null;
            return {
                name,
                ...(skill.currentLevel != null ? { currentLevel: Number(skill.currentLevel) } : {}),
                ...(skill.targetLevel != null ? { targetLevel: Number(skill.targetLevel) } : {}),
                ...(skill.gap != null ? { gap: Number(skill.gap) } : {}),
                ...(skill.evidenceStatus ? { evidenceStatus: skill.evidenceStatus } : {})
            };
        })
        .filter(Boolean);

    const rawGaps = Array.isArray(live.skillGaps) ? live.skillGaps : (Array.isArray(context?.skillGaps) ? context.skillGaps : []);
    const skillGaps = rawGaps
        .map((gap) => {
            const name = gap?.skillName || gap?.name;
            if (!name) return null;
            return {
                name,
                ...(gap.gap != null ? { gap: Number(gap.gap) } : {}),
                ...(gap.currentLevel != null ? { currentLevel: Number(gap.currentLevel) } : {}),
                ...(gap.targetLevel != null ? { targetLevel: Number(gap.targetLevel) } : {})
            };
        })
        .filter(Boolean);

    const roadmap = live.adaptiveRoadmap || context?.adaptiveRoadmap || {};
    const nextFocus = roadmap?.nextFocus || null;
    const jobTitle = live.selectedJob?.title || live.jobMatch?.job?.title || context?.selectedJob?.title || null;
    const matchScore = live.jobMatch?.matchScore ?? context?.jobMatch?.matchScore ?? null;

    const constraints = {};
    if (student.hoursPerWeek != null || student.hours_per_week != null) {
        constraints.hoursPerWeek = Number(student.hoursPerWeek ?? student.hours_per_week);
    }
    if (student.targetTimelineWeeks != null || student.target_timeline_weeks != null) {
        constraints.targetTimelineWeeks = Number(student.targetTimelineWeeks ?? student.target_timeline_weeks);
    }
    if (student.deadline) constraints.deadline = student.deadline;

    // Also capture capitalized or technical entities from messages
    const entityTokens = new Set();
    if (targetRole) entityTokens.add(String(targetRole));
    if (nextFocus) entityTokens.add(String(nextFocus));
    if (jobTitle) entityTokens.add(String(jobTitle));
    for (const s of skills.slice(0, 10)) entityTokens.add(s.name);
    for (const g of skillGaps.slice(0, 8)) entityTokens.add(g.name);

    for (const msg of Array.isArray(messages) ? messages : []) {
        const text = typeof msg === 'string' ? msg : String(msg?.content || '');
        const techMatches = text.match(/\b(?:React|Node\.js|PostgreSQL|Python|TypeScript|JavaScript|Docker|Kubernetes|AWS|SQL|GraphQL|Redis|Next\.js|Java|Go|Rust|C\+\+|REST|CI\/CD)\b/gi);
        if (techMatches) {
            for (const m of techMatches) entityTokens.add(m);
        }
    }

    return {
        targetRole,
        nextFocus,
        jobTitle,
        matchScore,
        skills: skills.slice(0, 12),
        skillGaps: skillGaps.slice(0, 8),
        constraints: Object.keys(constraints).length ? constraints : null,
        entitiesList: [...entityTokens]
    };
}

function trimStringValues(obj, maxStrLen) {
    if (typeof obj === 'string') {
        return obj.length > maxStrLen ? `${obj.slice(0, maxStrLen - 3)}...` : obj;
    }
    if (Array.isArray(obj)) {
        return obj.map((item) => trimStringValues(item, maxStrLen));
    }
    if (obj && typeof obj === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(obj)) {
            if (v === undefined || v === null || k === 'raw' || k === 'metadata' || k === 'evidenceRules' || k === 'unavailableEvidenceSources') {
                continue;
            }
            out[k] = trimStringValues(v, maxStrLen);
        }
        return out;
    }
    return obj;
}

export function compactContextObject(context = {}, tokenBudget = 1600) {
    if (context === null || context === undefined || (typeof context === 'object' && !Array.isArray(context) && Object.keys(context).length === 0)) {
        return {
            context: {},
            compacted: false,
            originalTokens: 0,
            finalTokens: 0,
            preservedEntities: extractKeyEntities({})
        };
    }

    const budget = Math.max(24, Number(tokenBudget) || 1600);
    const originalTokens = estimateTokens(context);
    const entities = extractKeyEntities(context);

    if (originalTokens <= budget) {
        return {
            context: structuredClone(context),
            compacted: false,
            originalTokens,
            finalTokens: originalTokens,
            preservedEntities: entities
        };
    }

    if (typeof context === 'string') {
        const compactedString = truncateToTokens(context, budget);
        return {
            context: compactedString,
            compacted: true,
            originalTokens,
            finalTokens: estimateTokens(compactedString),
            preservedEntities: entities
        };
    }

    // Stage 1: Compact platform data structures while keeping key grounded fields
    const live = context?.livePlatformData && typeof context.livePlatformData === 'object'
        ? context.livePlatformData
        : null;

    const stage1 = (() => {
        const source = live || context;
        const base = trimStringValues(source, 140);
        if (Array.isArray(base.skills)) {
            base.skills = entities.skills.slice(0, 12);
        }
        if (Array.isArray(base.skillGaps)) {
            base.skillGaps = entities.skillGaps.slice(0, 8);
        }
        if (Array.isArray(base.roadmap)) {
            base.roadmap = base.roadmap
                .filter((n) => n?.node_status !== 'completed')
                .slice(0, 8)
                .map((n) => ({
                    title: n.title,
                    status: n.node_status || n.status,
                    priority: n.priority
                }));
        }
        if (base.adaptiveRoadmap && Array.isArray(base.adaptiveRoadmap.nodes)) {
            base.adaptiveRoadmap = {
                targetRole: base.adaptiveRoadmap.targetRole,
                nextFocus: base.adaptiveRoadmap.nextFocus,
                nextReason: base.adaptiveRoadmap.nextReason,
                nodes: base.adaptiveRoadmap.nodes.slice(0, 6).map((n) => ({
                    title: n.title,
                    status: n.node_status || n.status
                }))
            };
        }
        if (Array.isArray(base.assessments)) {
            base.assessments = base.assessments.slice(0, 5);
        }
        if (Array.isArray(base.interviews)) {
            base.interviews = base.interviews.slice(0, 3);
        }
        if (Array.isArray(base.jobMatches)) {
            base.jobMatches = base.jobMatches.slice(0, 4);
        }
        if (Array.isArray(base.evidence)) {
            base.evidence = base.evidence.slice(0, 6);
        }
        if (Array.isArray(base.industryDemand)) {
            base.industryDemand = base.industryDemand.slice(0, 6);
        }
        return live
            ? {
                role: context.role,
                intent: context.intent,
                livePlatformData: base
            }
            : base;
    })();

    if (estimateTokens(stage1) <= budget) {
        return {
            context: stage1,
            compacted: true,
            originalTokens,
            finalTokens: estimateTokens(stage1),
            preservedEntities: entities
        };
    }

    // Stage 2: Grounded entity-first digest
    const stage2 = {
        ...(context.role ? { role: context.role } : {}),
        ...(context.intent ? { intent: context.intent } : {}),
        ...(entities.targetRole ? { targetRole: entities.targetRole } : {}),
        ...(entities.nextFocus ? { nextFocus: entities.nextFocus } : {}),
        ...(entities.jobTitle ? { selectedJob: entities.jobTitle, matchScore: entities.matchScore } : {}),
        ...(entities.constraints ? { constraints: entities.constraints } : {}),
        ...(entities.skills.length ? { topSkills: entities.skills.slice(0, 6) } : {}),
        ...(entities.skillGaps.length ? { topGaps: entities.skillGaps.slice(0, 5) } : {})
    };

    if (Object.keys(stage2).length > 0 && estimateTokens(stage2) <= budget) {
        return {
            context: stage2,
            compacted: true,
            originalTokens,
            finalTokens: estimateTokens(stage2),
            preservedEntities: entities
        };
    }

    // Stage 3: Tight fallback digest guaranteed within token cap
    const compactText = truncateToTokens(
        [
            entities.targetRole ? `Role:${entities.targetRole}` : '',
            entities.nextFocus ? `Focus:${entities.nextFocus}` : '',
            entities.skillGaps.length ? `Gaps:${entities.skillGaps.slice(0, 4).map((g) => `${g.name}(${g.gap ?? '?'})`).join(',')}` : '',
            entities.skills.length ? `Skills:${entities.skills.slice(0, 4).map((s) => s.name).join(',')}` : '',
            entities.jobTitle ? `Job:${entities.jobTitle}(${entities.matchScore ?? '?'}%)` : ''
        ].filter(Boolean).join(' | ') || JSON.stringify(stage2),
        budget
    );

    const stage3 = compactText ? { summary: compactText } : {};
    return {
        context: stage3,
        compacted: true,
        originalTokens,
        finalTokens: estimateTokens(stage3),
        preservedEntities: entities
    };
}

function summarizeDroppedMessages(droppedMessages, entities, summaryBudget) {
    if (!droppedMessages.length || summaryBudget < 16) return '';
    const snippets = [];
    for (let i = 0; i < droppedMessages.length; i += 1) {
        const msg = droppedMessages[i];
        const prefix = msg.role === 'assistant' ? 'AI' : 'User';
        const line = msg.content.replace(/\s+/g, ' ').trim();
        snippets.push(`${prefix}: ${truncateToTokens(line, 18)}`);
    }

    const entityPrefix = entities.entitiesList.length
        ? `Key entities: ${entities.entitiesList.slice(0, 8).join(', ')}. `
        : '';

    const header = `[Earlier ${droppedMessages.length} turn(s) compressed] ${entityPrefix}`;
    let body = snippets.slice(-6).join(' | ');
    let combined = `${header}${body}`.trim();

    if (estimateTokens(combined) > summaryBudget) {
        // Prefer latest dropped turns and entities
        for (let count = Math.min(snippets.length, 4); count >= 1; count -= 1) {
            body = snippets.slice(-count).join(' | ');
            combined = `${header}${body}`.trim();
            if (estimateTokens(combined) <= summaryBudget) break;
        }
    }

    return truncateToTokens(combined, summaryBudget);
}

export function compressConversation(messages = [], tokenBudget = 2400, options = {}) {
    const normalized = (Array.isArray(messages) ? messages : [])
        .map(normalizeMessage)
        .filter(Boolean);

    const originalTokens = normalized.reduce((sum, msg) => sum + estimateTokens(msg.content) + 4, 0);
    const budget = Math.max(32, Number(tokenBudget) || 2400);

    if (!normalized.length) {
        return {
            messages: [],
            compressed: false,
            droppedTurns: 0,
            summaryInserted: false,
            originalTokens: 0,
            finalTokens: 0
        };
    }

    if (originalTokens <= budget) {
        return {
            messages: normalized,
            compressed: false,
            droppedTurns: 0,
            summaryInserted: false,
            originalTokens,
            finalTokens: originalTokens
        };
    }

    const preserveRecent = Math.max(1, Math.min(12, Number(options.preserveRecentTurns) || 4));
    const systemMessages = normalized.filter((m) => m.role === 'system');
    const conversational = normalized.filter((m) => m.role !== 'system');
    const entities = options.entities || extractKeyEntities({}, conversational);

    // Reserve budget for system messages (up to 25% of message budget)
    let remainingBudget = budget;
    const keptSystem = [];
    for (const sysMsg of systemMessages) {
        const msgCost = estimateTokens(sysMsg.content) + 4;
        if (msgCost <= Math.floor(remainingBudget * 0.35) || conversational.length === 0) {
            keptSystem.push(sysMsg);
            remainingBudget -= msgCost;
        } else {
            const trimmed = truncateToTokens(sysMsg.content, Math.max(16, Math.floor(remainingBudget * 0.25)));
            if (trimmed) {
                keptSystem.push({ role: 'system', content: trimmed });
                remainingBudget -= estimateTokens(trimmed) + 4;
            }
        }
    }

    // Slide window of recent conversational turns to fit remainingBudget
    let windowSize = Math.min(preserveRecent, conversational.length);
    let recent = [];
    let dropped = [];

    while (windowSize >= 1) {
        const candidateRecent = conversational.slice(-windowSize);
        const recentCost = candidateRecent.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);
        if (recentCost <= remainingBudget || windowSize === 1) {
            recent = candidateRecent.map((m) => ({ ...m }));
            dropped = conversational.slice(0, conversational.length - windowSize);
            break;
        }
        windowSize -= 1;
    }

    // If the single latest turn still exceeds remainingBudget, trim it safely
    if (recent.length === 1) {
        const onlyCost = estimateTokens(recent[0].content) + 4;
        if (onlyCost > remainingBudget) {
            recent[0] = {
                ...recent[0],
                content: truncateToTokens(recent[0].content, Math.max(12, remainingBudget - 6))
            };
        }
    }

    const recentCost = recent.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);
    const summaryBudget = remainingBudget - recentCost - 4;
    const summaryText = dropped.length ? summarizeDroppedMessages(dropped, entities, summaryBudget) : '';

    const resultMessages = [
        ...keptSystem,
        ...(summaryText ? [{ role: 'system', content: summaryText }] : []),
        ...recent
    ];

    const finalTokens = resultMessages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);

    return {
        messages: resultMessages,
        compressed: true,
        droppedTurns: dropped.length,
        summaryInserted: Boolean(summaryText),
        originalTokens,
        finalTokens
    };
}

export function buildManagedContext(messages = [], context = {}, budget = {}) {
    const isNumericBudget = typeof budget === 'number';
    const maxTotalTokens = Math.max(
        64,
        Number(isNumericBudget ? budget : (budget?.maxTotalTokens ?? 4000)) || 4000
    );
    const reserveResponseTokens = Math.max(
        0,
        Math.min(Math.floor(maxTotalTokens * 0.5), Number(isNumericBudget ? 0 : (budget?.reserveResponseTokens ?? 0)) || 0)
    );
    const usableTokens = Math.max(48, maxTotalTokens - reserveResponseTokens);

    const hasContext = context !== null && context !== undefined
        && (typeof context === 'string' ? context.trim().length > 0 : Object.keys(context).length > 0);
    const hasMessages = Array.isArray(messages) && messages.length > 0;

    let maxContextTokens;
    let maxMessageTokens;

    if (!isNumericBudget && Number.isFinite(Number(budget?.maxContextTokens)) && Number.isFinite(Number(budget?.maxMessageTokens))) {
        maxContextTokens = Math.max(0, Number(budget.maxContextTokens));
        maxMessageTokens = Math.max(0, Number(budget.maxMessageTokens));
    } else if (hasContext && hasMessages) {
        maxContextTokens = Math.floor(usableTokens * 0.4);
        maxMessageTokens = usableTokens - maxContextTokens;
    } else if (hasContext) {
        maxContextTokens = usableTokens;
        maxMessageTokens = 0;
    } else {
        maxContextTokens = 0;
        maxMessageTokens = usableTokens;
    }

    const entities = extractKeyEntities(context, messages);
    const contextResult = compactContextObject(context, maxContextTokens || 1);

    // Reallocate any unused context budget to conversation messages
    const spareContextTokens = Math.max(0, maxContextTokens - contextResult.finalTokens);
    const effectiveMessageBudget = Math.max(32, maxMessageTokens + spareContextTokens);

    const conversationResult = compressConversation(messages, effectiveMessageBudget, {
        preserveRecentTurns: isNumericBudget ? 4 : (budget?.preserveRecentTurns ?? 4),
        entities
    });

    const contextText = hasContext
        ? (typeof contextResult.context === 'string'
            ? contextResult.context
            : JSON.stringify(contextResult.context))
        : '';

    const finalTokens = contextResult.finalTokens + conversationResult.finalTokens;

    return {
        messages: conversationResult.messages,
        context: contextResult.context,
        contextText,
        systemPromptSuffix: contextText ? `\nGROUNDED CONTEXT:\n${contextText}` : '',
        entities,
        budget: {
            maxTotalTokens,
            usableTokens,
            originalTokens: contextResult.originalTokens + conversationResult.originalTokens,
            finalTokens,
            contextTokens: contextResult.finalTokens,
            messageTokens: conversationResult.finalTokens,
            withinBudget: finalTokens <= usableTokens
        },
        compacted: contextResult.compacted || conversationResult.compressed,
        compressionDetails: {
            contextCompacted: contextResult.compacted,
            conversationCompressed: conversationResult.compressed,
            droppedTurns: conversationResult.droppedTurns,
            summaryInserted: conversationResult.summaryInserted
        }
    };
}
