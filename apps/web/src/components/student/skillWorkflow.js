export const WORKFLOW_STAGES = [
    { title: 'Foundations', subtitle: 'Start with the essentials' },
    { title: 'Core skills', subtitle: 'Languages and data' },
    { title: 'Build & structure', subtitle: 'Apply your knowledge' },
    { title: 'Connect & deliver', subtitle: 'Services and deployment' },
    { title: 'Put it into practice', subtitle: 'Your career direction' }
];
const normalize = value => String(value || '').trim().toLowerCase();
const clamp = value => Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Math.round(Number(value)))) : 0;
function stageFor(name) {
    const n = normalize(name);
    if (/fundamental|basic|version control/.test(n) || n === 'git') return 0;
    if (/express|rest|docker|next|cloud|deployment|api|kubernetes/.test(n)) return 3;
    if (/node|react|database design|pandas|typescript|machine learning|architecture/.test(n)) return 2;
    return 1;
}
export function buildSkillWorkflow(graph) {
    const byId = new Map();
    for (const item of [...(graph.skills || []), ...(graph.gaps || [])]) {
        const name = String(item.skillName || item.name || '').trim();
        if (!name) continue;
        const id = String(item.skillId || item.id || normalize(name));
        const previous = byId.get(id);
        byId.set(id, { id, name, stage: stageFor(name), score: clamp(item.currentLevel ?? item.current_level ?? item.score ?? item.have ?? previous?.score ?? 0), target: clamp(item.targetLevel ?? item.target_level ?? item.need ?? previous?.target ?? 80) });
    }
    const skills = [...byId.values()].sort((a,b) => a.stage - b.stage || a.name.localeCompare(b.name));
    const aliases = new Map(skills.flatMap(skill => [[normalize(skill.id),skill],[normalize(skill.name),skill]]));
    const dependencies = (graph.dependencies || []).map((edge,index) => {
        const from = aliases.get(normalize(edge.sourceSkillId)) || aliases.get(normalize(edge.sourceSkillName));
        const to = aliases.get(normalize(edge.targetSkillId)) || aliases.get(normalize(edge.targetSkillName));
        return { key: String(edge.id || index), from: from?.id || String(edge.sourceSkillId || ''), to: to?.id || String(edge.targetSkillId || ''), fromName: from?.name || edge.sourceSkillName || 'Unlisted skill', toName: to?.name || edge.targetSkillName || 'Unlisted skill', type: edge.relationshipType || 'related' };
    });
    return { skills, stages: WORKFLOW_STAGES.map((_,index) => skills.filter(skill=>skill.stage===index)), dependencies, nextSkill: skills.find(skill=>skill.score<skill.target) || null };
}
