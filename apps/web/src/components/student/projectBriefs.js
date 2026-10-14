// Original practice briefs. Completion is recorded separately from faculty review.
const milestone = (title, summary, steps, verification) => ({ title, summary, steps, verification, targetFile: 'Your project repository', code: '// Implement this requirement in your own stack.\n// Commit the implementation and tests together.' });
export const projectBriefs = [
  {
    id: 'campus_service_desk', title: 'Campus Service Desk', track: 'Backend & Cloud', category: 'PUBLIC SERVICE · WORKFLOW',
    desc: 'Build a complaint-to-resolution workflow for a campus. Students report issues, staff triage requests, and each update leaves an audit trail.',
    duration: '2–3 weeks', level: 'Intermediate', tags: ['REST API', 'PostgreSQL', 'Authorization', 'Testing'],
    architecturePillars: ['Users: students, maintenance staff and a campus administrator', 'Constraint: students can access only their own requests; staff see assigned work', 'Success: every status change has an actor, timestamp and reason', 'Deliver: repository, setup guide, automated tests and a three-minute walkthrough'],
    milestones: [
      milestone('Define the workflow and data model', 'Turn a stakeholder brief into a small, testable scope.', ['Document open → assigned → in progress → resolved transitions.', 'Model users, tickets, assignments and append-only events.', 'Use synthetic records; include ten realistic issue examples.'], 'A reviewer can trace one sample ticket through your schema.'),
      milestone('Build access-controlled ticket APIs', 'Persist work and enforce ownership on every request.', ['Implement ticket creation, listing and detail views.', 'Enforce student ownership and staff assignment checks on the server.', 'Validate issue descriptions, locations and priority.'], 'Tests prove one student cannot read or edit another student’s ticket.'),
      milestone('Make updates reliable', 'Handle simultaneous staff actions without losing history.', ['Use transactions for status changes and audit events.', 'Reject invalid transitions and stale updates.', 'Show loading, retry and empty states in the interface.'], 'Two competing updates cannot silently overwrite each other.'),
      milestone('Deliver and demonstrate', 'Package evidence another person can reproduce.', ['Include setup instructions and test commands in README.', 'Test authorization, invalid input and the full resolution flow.', 'Record a walkthrough and document remaining limitations.'], 'A fresh checkout can run the documented test suite.')
    ], starterCode: '# Campus Service Desk\n\n## Problem and users\n## Setup\n## Data model\n## API contracts\n## Test commands\n## Demo walkthrough\n## Known limitations'
  },
  {
    id: 'accessible_opportunity_board', title: 'Accessible Opportunity Board', track: 'Frontend & Accessibility', category: 'STUDENT SERVICES · ACCESSIBILITY',
    desc: 'Help students find internships with keyboard-friendly filters, saved opportunities and transparent application deadlines.',
    duration: '1–2 weeks', level: 'Intermediate', tags: ['React', 'Accessibility', 'Search', 'Testing'],
    architecturePillars: ['Users: students browsing on phones and assistive technology', 'Constraint: every action works using only a keyboard', 'Success: filters survive a refresh and deadlines include timezone context', 'Deliver: responsive UI, fixture dataset, accessibility notes and tests'],
    milestones: [
      milestone('Model opportunities and states', 'Start from a clear content contract.', ['Create labelled sample listings with eligibility, location and closing date.', 'Design loading, no-results and failure states.', 'Document your filter and sort rules.'], 'Expired and missing-date listings have explicit labels.'),
      milestone('Implement search and saved listings', 'Make navigation predictable.', ['Sync search and filters with URL parameters.', 'Persist bookmarks and provide an undo action.', 'Announce result counts accessibly.'], 'A shared URL reproduces the same filtered view.'),
      milestone('Verify keyboard and mobile use', 'Test the core journey.', ['Use labelled controls and visible focus states.', 'Test at 360px width and with keyboard only.', 'Test search, filter reset and persistence.'], 'A user can find and save a listing without a mouse.')
    ], starterCode: '# Accessible Opportunity Board\n\n## Dataset (synthetic)\n## Filter contract\n## Keyboard journey\n## Test evidence\n## Limitations'
  },
  {
    id: 'water_quality_pipeline', title: 'Water Quality Data Monitor', track: 'Data & Analytics', category: 'ENVIRONMENT · DATA QUALITY',
    desc: 'Turn messy sample sensor readings into a traceable dashboard with missing-data flags, unit validation and configurable threshold alerts.',
    duration: '2–3 weeks', level: 'Intermediate', tags: ['Python', 'ETL', 'PostgreSQL', 'Data Quality'],
    architecturePillars: ['Users: an operations analyst investigating sensor records', 'Constraint: use synthetic data and clearly label simulated alerts', 'Success: every rejected row includes a reason and original source reference', 'Deliver: reproducible pipeline, dashboard, quality report and tests'],
    milestones: [
      milestone('Create an ingestion contract', 'Define what a valid reading means.', ['Specify timestamp, sensor ID, measurement, unit and source.', 'Create fixtures with duplicate, missing and invalid values.', 'Document timezone and unit conversion rules.'], 'Fixtures include at least one example of every validation failure.'),
      milestone('Build repeatable ingestion', 'Preserve raw data and explain transformations.', ['Keep raw input separate from normalized records.', 'Quarantine invalid rows with reasons.', 'Make repeated imports idempotent.'], 'Importing the same file twice creates no duplicate readings.'),
      milestone('Show trends and uncertainty', 'Keep missing observations visible.', ['Add sensor and date filters with quality counts.', 'Use configurable demonstration thresholds.', 'Do not turn missing data into zero readings.'], 'A reviewer can trace a chart point back to its source row.'),
      milestone('Test and package the pipeline', 'Make the result reproducible.', ['Test parsing, duplicate handling and unit conversion.', 'Publish setup instructions and a sample quality report.', 'Explain that this is a simulation, not a safety certification.'], 'A fresh run reproduces record and rejection counts.')
    ], starterCode: '# Water Quality Data Monitor\n\n## Synthetic data contract\n## Ingestion command\n## Validation rules\n## Quality report\n## Dashboard\n## Limitations'
  }
];
