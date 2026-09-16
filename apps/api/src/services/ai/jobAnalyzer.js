import pool from '../db.js';
import { generateAI } from './provider.js';

function cleanJson(text) {
    const cleaned = String(text || '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();

    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');

    if (start === -1 || end === -1) {
        throw new Error('AI returned invalid JSON');
    }

    return JSON.parse(cleaned.slice(start, end + 1));
}

export async function analyzeJobDescription(description) {
    if (!description || description.trim().length < 20) {
        throw new Error('Job description is too short');
    }

    const skillsResult = await pool.query(`
        SELECT
            s.id,
            s.name,
            COALESCE(
                json_agg(sa.alias) FILTER (WHERE sa.alias IS NOT NULL),
                '[]'
            ) AS aliases
        FROM skills s
        LEFT JOIN skill_aliases sa
            ON sa.skill_id = s.id
        GROUP BY s.id, s.name
        ORDER BY s.name
    `);

    const skillDictionary = skillsResult.rows.map(row => ({
        id: row.id,
        name: row.name,
        aliases: row.aliases
    }));

    const aiResult = await generateAI({
        system: `
You are SkillBridge AI Job Intelligence Agent.

Analyze the supplied job description.

Return ONLY valid JSON.

Schema:
{
  "role": "string",
  "roleConfidence": 0,
  "experienceMin": 0,
  "experienceMax": 0,
  "employmentType": "string",
  "skills": [
    {
      "name": "string",
      "importance": 1,
      "reason": "string"
    }
  ],
  "summary": "string"
}

Rules:
- Do not invent skills.
- Extract only skills clearly supported by the job description.
- importance must be 1-5.
- roleConfidence must be 0-100.
- Keep summary short.
`,
        user: `
JOB DESCRIPTION:

${description}

KNOWN SKILLS FROM SKILLBRIDGE DATABASE:

${JSON.stringify(skillDictionary)}
`
    });

    const parsed = cleanJson(aiResult);

    const normalizedSkills = [];

    for (const item of Array.isArray(parsed.skills) ? parsed.skills : []) {
        const name = String(item.name || '').trim().toLowerCase();

        const match = skillDictionary.find(
            skill =>
                skill.name.toLowerCase() === name ||
                skill.aliases.some(
                    alias => String(alias).toLowerCase() === name
                )
        );

        if (!match) continue;

        normalizedSkills.push({
            id: match.id,
            name: match.name,
            importance: Math.min(
                5,
                Math.max(1, Number(item.importance) || 3)
            ),
            reason: String(item.reason || '')
        });
    }

    return {
        role: parsed.role || 'Unknown',
        roleConfidence: Number(parsed.roleConfidence) || 0,
        experienceMin: Number(parsed.experienceMin) || 0,
        experienceMax: Number(parsed.experienceMax) || 0,
        employmentType: parsed.employmentType || 'Not specified',
        skills: normalizedSkills,
        skillCount: normalizedSkills.length,
        summary: parsed.summary || ''
    };
}