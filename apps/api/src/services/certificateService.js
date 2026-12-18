import { randomBytes } from 'node:crypto';
import { query as defaultQuery } from './db.js';
import { buildPdfReport } from './reporting/pdfBuilder.js';

export function generateVerificationCode() {
    return `SB-CERT-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function issueDigitalCertificate({ userId, title, skillName = null, score = null, metadata = {}, dbQuery = defaultQuery }) {
    const cleanTitle = String(title || '').trim().slice(0, 180);
    if (!cleanTitle) {
        const err = new Error('Certificate title is required.');
        err.statusCode = 400;
        throw err;
    }

    const code = generateVerificationCode();
    const numericScore = Number.isFinite(Number(score))
        ? Math.max(0, Math.min(100, Number(score)))
        : null;

    const saved = await dbQuery(
        `INSERT INTO digital_certificates (user_id, verification_code, title, skill_name, score, metadata)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING *`,
        [
            userId,
            code,
            cleanTitle,
            skillName ? String(skillName).trim().slice(0, 100) : null,
            numericScore,
            JSON.stringify(metadata || {})
        ]
    );
    return saved.rows[0];
}

export async function listUserCertificates(userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT * FROM digital_certificates
         WHERE user_id = $1
         ORDER BY issued_at DESC`,
        [userId]
    );
    return res.rows;
}

export async function verifyCertificatePublic(code, dbQuery = defaultQuery) {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!/^SB-CERT-[A-Z0-9]{6,16}$/.test(cleanCode)) {
        return null;
    }
    const res = await dbQuery(
        `SELECT dc.verification_code, dc.title, dc.skill_name, dc.issuer, dc.score,
                dc.status, dc.issued_at, u.name AS recipient_name
         FROM digital_certificates dc
         INNER JOIN users u ON u.id = dc.user_id
         WHERE dc.verification_code = $1
         LIMIT 1`,
        [cleanCode]
    );
    if (!res.rows.length) return null;
    const row = res.rows[0];
    return {
        valid: row.status === 'active',
        verificationCode: row.verification_code,
        recipientName: row.recipient_name,
        title: row.title,
        skillName: row.skill_name,
        issuer: row.issuer,
        score: row.score != null ? Math.round(Number(row.score)) : null,
        status: row.status,
        issuedAt: row.issued_at
    };
}

export async function buildCertificatePdfBuffer(certId, userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT dc.*, u.name AS recipient_name
         FROM digital_certificates dc
         INNER JOIN users u ON u.id = dc.user_id
         WHERE dc.id = $1 AND dc.user_id = $2
         LIMIT 1`,
        [certId, userId]
    );
    if (!res.rows.length) return null;
    const cert = res.rows[0];

    return buildPdfReport({
        title: 'Certificate of Verified Achievement',
        subtitle: cert.issuer,
        generatedAt: cert.issued_at || new Date().toISOString(),
        metadata: {
            Recipient: cert.recipient_name || 'SkillBridge Learner',
            Credential: cert.title,
            Skill: cert.skill_name || 'Core Readiness',
            Score: cert.score != null ? `${Math.round(Number(cert.score))}%` : 'Verified',
            'Verification Code': cert.verification_code,
            Status: cert.status
        },
        sections: [
            {
                heading: 'Credential Attestation',
                description: `This certificate verifies that ${cert.recipient_name || 'the holder'} satisfied the recorded SkillBridge AI milestone "${cert.title}" under verification code ${cert.verification_code}.`
            },
            {
                heading: 'Public QR Verification',
                description: `Verify authenticity online by entering ${cert.verification_code} on the SkillBridge Certificate Verification portal.`
            }
        ]
    });
}
