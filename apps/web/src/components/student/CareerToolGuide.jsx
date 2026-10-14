import { Link } from 'react-router-dom';
import './career-tools.css';

const guides = {
  resume: ['Turn your resume into a revision plan', ['Upload a text-based PDF', 'Check the rubric and missing evidence', 'Revise your PDF and compare again'], 'Scores reflect this tool’s rubric, not an employer ATS or a hiring prediction.', 'Prepare interview questions', '/student/interview'],
  interview: ['Prepare from your actual experience', ['Upload your resume and optional job description', 'Answer each question before revealing the guide', 'Practise the weakest areas in a mock interview'], 'AI output can be incomplete. General question-bank results are labeled separately.', 'Start a mock interview', '/student/mock-interview'],
  'mock-interview': ['Practise a complete interview conversation', ['Choose role, format and timebox', 'Explain your own decisions and examples', 'Review feedback and choose one improvement'], 'Practice feedback is a learning signal. It does not certify job readiness.', 'Review your learning path', '/student/learn'],
  mentor: ['Make your next decision concrete', ['Ask one specific career question', 'Check the advice against your saved profile', 'Choose an action you can complete this week'], 'Guidance uses available profile and market records. Ask for assumptions when evidence is missing.', 'Open your project options', '/student/projects'],
  projects: ['Build work you can demonstrate', ['Choose a brief and inspect its milestones', 'Implement and test your own solution', 'Submit repository evidence for review'], 'Starter snippets illustrate an approach. Completing a checklist is not the same as an approved project.', 'Review your skill gaps', '/student/skills'],
  simulator: ['Compare options before changing your plan', ['Choose one assumption to change', 'Compare the baseline with the scenario', 'Use the result to plan your next action'], 'A scenario is an estimate, not a promise. Running it does not edit your profile.', 'Update career preferences', '/student/profile'],
  achievements: ['See what your activity supports', ['Record skills honestly', 'Complete assessments and practical work', 'Use reviewed evidence in your career story'], 'Milestones below come from saved activity. They are not professional certifications.', 'Continue your learning', '/student/learn'],
};

export default function CareerToolGuide({ tool }) {
  const guide = guides[tool];
  if (!guide) return null;
  const [title, steps, note, action, path] = guide;
  return <section className="career-tool-guide" aria-label="How this career tool works">
    <div className="career-tool-guide-heading"><div><small>BUILD YOUR CAREER</small><h2>{title}</h2></div><Link to={path}>{action} →</Link></div>
    <ol>{steps.map((step, i) => <li key={step}><span>{i + 1}</span>{step}</li>)}</ol>
    <p>{note}</p>
  </section>;
}
