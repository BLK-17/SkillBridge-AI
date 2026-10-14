export function numericRecord(value) {
    if (value == null || String(value).trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

export function compareRecordedSkills(required, recorded) {
    const names = values => [...new Map((Array.isArray(values) ? values : [])
        .map(value => typeof value === 'string' ? value : value?.name || value?.skill_name || value?.skill || '')
        .map(value => value.trim()).filter(Boolean)
        .map(value => [value.toLowerCase(), value])).values()];
    const requirements = names(required);
    const available = new Set(names(recorded).map(value => value.toLowerCase()));
    const matchingSkills = requirements.filter(value => available.has(value.toLowerCase()));
    const missingSkills = requirements.filter(value => !available.has(value.toLowerCase()));
    const dynamicMatchScore = requirements.length ? Math.round(matchingSkills.length / requirements.length * 100) : null;
    return {
        matchingSkills, missingSkills, dynamicMatchScore,
        recommendationRationale: requirements.length
            ? `${matchingSkills.length} of ${requirements.length} required skills appear in this candidate's records. Confirm proficiency through assessments and project review.`
            : 'This opening has no recorded skill requirements. Add requirements before comparing candidates.'
    };
}

export function academicYear(date = new Date()) {
    const year = date.getMonth() >= 6 ? date.getFullYear() : date.getFullYear() - 1;
    return `${year}-${String(year + 1).slice(-2)}`;
}

export function csvCell(value) {
    const text = String(value ?? '');
    return `"${(/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
}
