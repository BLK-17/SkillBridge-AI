-- =========================================================
-- SKILLBRIDGE AI — LMI SEED DATA
-- =========================================================

-- =========================================================
-- SKILL TAXONOMY
-- =========================================================

INSERT INTO skills (name, category, description)
VALUES
('Python', 'Programming', 'General-purpose programming language'),

('JavaScript', 'Programming', 'Programming language for web applications'),

('TypeScript', 'Programming', 'Typed superset of JavaScript'),

('Java', 'Programming', 'Object-oriented programming language'),

('C++', 'Programming', 'General-purpose compiled programming language'),

('React', 'Web Development', 'Frontend library for building web interfaces'),

('Node.js', 'Web Development', 'JavaScript runtime for backend development'),

('HTML', 'Web Development', 'Markup language for web pages'),

('CSS', 'Web Development', 'Styling language for web interfaces'),

('REST API', 'Web Development', 'HTTP-based API development'),

('PostgreSQL', 'Database', 'Relational database system'),

('MongoDB', 'Database', 'Document-oriented NoSQL database'),

('SQL', 'Database', 'Structured query language'),

('Docker', 'Cloud & DevOps', 'Containerization platform'),

('Kubernetes', 'Cloud & DevOps', 'Container orchestration platform'),

('AWS', 'Cloud Computing', 'Amazon Web Services cloud platform'),

('Azure', 'Cloud Computing', 'Microsoft Azure cloud platform'),

('CI/CD', 'Cloud & DevOps', 'Continuous integration and delivery'),

('Linux', 'Cloud & DevOps', 'Linux operating system and administration'),

('Machine Learning', 'Artificial Intelligence', 'Machine learning algorithms and workflows'),

('Deep Learning', 'Artificial Intelligence', 'Neural-network based machine learning'),

('Generative AI', 'Artificial Intelligence', 'AI systems capable of generating content'),

('Natural Language Processing', 'Artificial Intelligence', 'Processing and understanding human language'),

('Data Analysis', 'Data', 'Analysis and interpretation of datasets'),

('Pandas', 'Data', 'Python data analysis library'),

('NumPy', 'Data', 'Python numerical computing library'),

('Power BI', 'Data', 'Business intelligence and visualization platform'),

('Cybersecurity', 'Cybersecurity', 'Protection of systems and information'),

('Network Security', 'Cybersecurity', 'Security of computer networks'),

('Ethical Hacking', 'Cybersecurity', 'Authorized security testing'),

('Git', 'Software Engineering', 'Distributed version control'),

('GitHub', 'Software Engineering', 'Software collaboration platform'),

('Problem Solving', 'Professional Skills', 'Analytical problem solving'),

('Communication', 'Professional Skills', 'Professional communication'),

('Agile', 'Professional Skills', 'Agile software development practices')

ON CONFLICT (name) DO NOTHING;


-- =========================================================
-- SKILL ALIASES
-- =========================================================

INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'JS', 'javascript'
FROM skills
WHERE name = 'JavaScript'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'TS', 'typescript'
FROM skills
WHERE name = 'TypeScript'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'Postgres', 'postgresql'
FROM skills
WHERE name = 'PostgreSQL'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'NodeJS', 'node.js'
FROM skills
WHERE name = 'Node.js'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'ReactJS', 'react'
FROM skills
WHERE name = 'React'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'ML', 'machine learning'
FROM skills
WHERE name = 'Machine Learning'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'GenAI', 'generative ai'
FROM skills
WHERE name = 'Generative AI'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'NLP', 'natural language processing'
FROM skills
WHERE name = 'Natural Language Processing'
ON CONFLICT (normalized_alias) DO NOTHING;


INSERT INTO skill_aliases (skill_id, alias, normalized_alias)
SELECT id, 'PowerBI', 'power bi'
FROM skills
WHERE name = 'Power BI'
ON CONFLICT (normalized_alias) DO NOTHING;