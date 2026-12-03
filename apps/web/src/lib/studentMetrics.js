const level = value => Math.max(0, Math.min(100, Number(value) || 0));

export function studentMetrics(skills = [], evidence = []) {
    const totalCurrent = skills.reduce((sum, skill) => sum + level(skill.have ?? skill.currentLevel), 0);
    const totalTarget = skills.reduce((sum, skill) => sum + level(skill.need ?? skill.targetLevel), 0);
    return {
        averageRecordedLevel: skills.length ? Math.round(totalCurrent / skills.length) : 0,
        confidence: evidence.length ? Math.round(evidence.reduce((sum, item) => sum + level(Number(item.confidence) * 100), 0) / evidence.length) : 0,
        readiness: totalTarget ? Math.round(Math.min(100, totalCurrent / totalTarget * 100)) : 0,
        verified: evidence.filter(item => item.status === 'verified').length
    };
}
