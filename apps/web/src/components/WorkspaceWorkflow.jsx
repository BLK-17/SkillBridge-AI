import { Link } from 'react-router-dom';
import './student/career-tools.css';

const college = {
  dashboard: ['Plan from your institution’s records', 'Review coverage and missing data', 'Inspect priority skill gaps', 'Choose a curriculum action', 'gaps'],
  curriculum: ['Review what your syllabus actually covers', 'Enter a course and its learning outcomes', 'Review extracted skills against the syllabus', 'Save the mapping and recheck alignment', 'gaps'],
  whatif: ['Compare a curriculum change before adopting it', 'Choose a missing skill', 'Compare current and proposed coverage', 'Review delivery effort with faculty', 'curriculum-actions'],
  demand: ['Use employer demand as one planning input', 'Inspect recorded demand signals', 'Compare them with course coverage', 'Discuss changes with faculty', 'curriculum'],
  emerging: ['Investigate skills before adding them', 'Review the available trend signals', 'Check relevance to your programme', 'Evaluate a small teaching pilot', 'whatif'],
  gaps: ['Turn a coverage gap into a teaching decision', 'Review missing or weakly covered skills', 'Check the mapped course content', 'Plan an owner and delivery activity', 'curriculum-actions'],
  placements: ['Report recorded placement outcomes', 'Check the reporting cohort', 'Review recorded offers and placements', 'Compare outcomes with skill coverage', 'talent'],
  talent: ['Review student evidence before outreach', 'Inspect recorded skills and match scores', 'Check assessments and project evidence', 'Coordinate the next step with placement staff', 'project-reviews'],
  feedback: ['Use employer feedback in curriculum review', 'Read the original survey context', 'Compare repeated skill gaps', 'Review a proposed teaching change', 'curriculum-actions'],
  'early-warning': ['Investigate a warning before taking action', 'Review the signal and its data', 'Confirm the gap with faculty', 'Choose a proportionate curriculum response', 'curriculum-actions'],
  'project-reviews': ['Assess submitted work with a rubric', 'Open the submitted repository evidence', 'Review implementation and tests', 'Record feedback and the review decision', 'talent'],
  'curriculum-actions': ['Take recommendations into faculty planning', 'Review the supporting skill gap', 'Discuss scope, owner and delivery effort', 'Update the approved course mapping', 'curriculum'],
  heatmap: ['Explore regional records in context', 'Select a district', 'Inspect available demand and supply', 'Compare the relevant skills with your courses', 'demand']
};
const industry = {
  talent: ['Plan hiring from recorded demand', 'Review openings and skill requirements', 'Inspect candidate evidence', 'Track your local recruitment notes', 'search'],
  jobs: ['Publish a clear, reviewable role', 'Enter role, location and experience range', 'Review required skills and openings', 'Preview and publish the posting', 'search'],
  search: ['Review candidates with supporting evidence', 'Choose a role and filter profiles', 'Compare recorded skills and gaps', 'Save a shortlist for human review', 'jobs'],
  connect: ['Prepare an institutional conversation', 'Review the institution’s available records', 'Download a partnership inquiry draft', 'Use your own email to contact the placement team', 'feedback'],
  feedback: ['Record your team’s hiring observations', 'Choose the skill and hiring context', 'Rate demand with concrete observations', 'Submit the survey for curriculum planning', 'demand'],
  demand: ['Interpret demand within this dataset', 'Review postings and employer ratings', 'Inspect the skills behind the score', 'Use findings to refine a job requirement', 'jobs'],
  emerging: ['Explore potential future requirements', 'Inspect available emerging signals', 'Validate relevance with your hiring team', 'Revise role requirements when supported', 'jobs'],
  districts: ['Compare available regional signals', 'Select a district', 'Check demand and candidate availability', 'Review profiles before outreach', 'search'],
  'hiring-map': ['Explore where your requirements overlap supply', 'Select a district or skill', 'Inspect recorded demand and supply', 'Open candidate search for a closer review', 'search'],
  assist: ['Ask a focused workforce question', 'Specify the skill, role or district', 'Check the answer against available records', 'Review evidence before a hiring decision', 'demand']
};

export default function WorkspaceWorkflow({ role, section }) {
  const aliases = { 'what-if': 'whatif', 'district-heatmap': 'heatmap', warnings: 'early-warning', earlywarning: 'early-warning', actions: 'curriculum-actions', 'curriculum-action': 'curriculum-actions', 'hiring-opportunity-map': 'hiring-map' };
  const catalog = role === 'college' ? college : industry;
  const key = aliases[section] || (role === 'college' && section === 'districts' ? 'heatmap' : role === 'industry' && section === 'heatmap' ? 'hiring-map' : section);
  const config = catalog[key];
  if (!config) return null;
  return <section className="career-tool-guide" style={{ margin: '24px 24px 0', maxWidth: 1200 }} aria-label="Workspace workflow">
    <div className="career-tool-guide-heading"><div><small>{role === 'college' ? 'ACADEMIC PLANNING' : 'HIRING WORKSPACE'}</small><h2>{config[0]}</h2></div><Link to={`/${role}/${config[4]}`}>Next workspace →</Link></div>
    <ol>{config.slice(1, 4).map((text, index) => <li key={text}><span>{index + 1}</span>{text}</li>)}</ol>
    <p>{role === 'college' ? 'Coverage and match scores are planning signals, not placement guarantees. Simulations and recommendations require faculty review.' : 'Scores compare recorded data; they do not certify candidates or predict hiring outcomes. Shortlists, pipeline notes and job drafts are saved only in this browser for your account.'}</p>
  </section>;
}
