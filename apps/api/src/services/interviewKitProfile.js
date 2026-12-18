const skills = ['React', 'Node.js', 'JavaScript', 'TypeScript', 'Python', 'Java', 'SQL', 'PostgreSQL', 'MongoDB', 'Docker', 'Kubernetes', 'AWS', 'Git', 'REST API', 'GraphQL', 'Express', 'Tailwind', 'HTML', 'CSS', 'Redux', 'C++', 'Go'];
function mentions(text, skill) {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i').test(text);
}
export function extractInterviewKitProfile(resumeText = '', jobDescription = '') {
  const detected = skills.filter(skill => mentions(resumeText, skill));
  const required = skills.filter(skill => mentions(jobDescription, skill));
  return {
    name: 'Not extracted', experience: 'Not determined', level: 'Not determined',
    skills: detected, projects: [], strengths: [], gaps: [],
    summary: detected.length ? `Keywords found in the resume: ${detected.join(', ')}. Experience and proficiency have not been verified.` : 'No supported skill keywords were found. Use the general practice questions and review your resume text.',
    jdMatch: { matched: required.filter(skill => detected.includes(skill)), missing: required.filter(skill => !detected.includes(skill)) },
  };
}
