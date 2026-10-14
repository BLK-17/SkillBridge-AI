export function getCareerMilestones(skills = [], assessments = []) {
  const scores = assessments.map(item => {
    const score = Number(item.score);
    const max = Number(item.maxScore ?? item.max_score ?? 100);
    return item.score != null && Number.isFinite(score) && Number.isFinite(max) && max > 0 && score >= 0 && score <= max ? score / max * 100 : null;
  }).filter(value => value !== null);
  return [
    { title: 'First skill recorded', done: skills.length >= 1, detail: `${skills.length} skills in your profile. Self-reported levels are not verification.`, path: '/student/skills', action: 'Manage skills' },
    { title: 'Three-skill profile', done: skills.length >= 3, detail: `${Math.min(skills.length, 3)}/3 skills recorded. Add the skills you actually use.`, path: '/student/skills', action: 'Build your profile' },
    { title: 'First assessment completed', done: assessments.length >= 1, detail: `${assessments.length} saved assessment attempts.`, path: '/student/assessments', action: 'Take an assessment' },
    { title: 'Assessment score of 80%+', done: scores.some(score => score >= 80), detail: scores.length ? `Best recorded score: ${Math.round(Math.max(...scores))}%. This is an assessment result, not a hiring certification.` : 'Complete an assessment to establish a baseline.', path: '/student/assessments', action: 'Practise and assess' },
  ];
}
