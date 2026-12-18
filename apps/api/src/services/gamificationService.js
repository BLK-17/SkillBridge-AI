import { query as defaultQuery } from './db.js';

export const CHALLENGES_CATALOG = [
    { slug: 'streak-3-days', title: '3-Day Learning Streak', description: 'Check in and practice for 3 consecutive days.', target: 3, xpReward: 150 },
    { slug: 'solve-coding-challenge', title: 'Algorithmic Sprinter', description: 'Complete coding exercises in the Coding Arena.', target: 2, xpReward: 200 },
    { slug: 'complete-interview', title: 'Interview Finisher', description: 'Complete a 5-question AI mock interview.', target: 1, xpReward: 250 },
    { slug: 'earn-certificate', title: 'Credential Collector', description: 'Earn a verifiable SkillBridge digital certificate.', target: 1, xpReward: 180 }
];

const BADGE_RULES = [
    { id: 'first-spark', name: 'First Spark', description: 'Earned your first 50 XP on SkillBridge.', check: (p) => p.xp >= 50 },
    { id: 'streak-keeper', name: 'Streak Keeper', description: 'Maintained a 3-day learning streak.', check: (p) => p.longest_streak >= 3 },
    { id: 'rising-builder', name: 'Rising Builder', description: 'Reached Level 3 (500+ XP).', check: (p) => p.xp >= 500 },
    { id: 'skillbridge-master', name: 'Career Ready Champion', description: 'Reached Level 5 (1000+ XP).', check: (p) => p.xp >= 1000 }
];

export function calculateLevelFromXp(xp = 0) {
    return Math.max(1, Math.floor(Math.max(0, Number(xp) || 0) / 250) + 1);
}

export function evaluateBadges(profile) {
    return BADGE_RULES.map((rule) => ({
        id: rule.id,
        name: rule.name,
        description: rule.description,
        unlocked: rule.check(profile)
    }));
}

export async function getOrCreateGamificationProfile(userId, dbQuery = defaultQuery) {
    await dbQuery(
        `INSERT INTO gamification_profiles (user_id, xp, level, current_streak, longest_streak)
         VALUES ($1, 0, 1, 0, 0)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId]
    );
    const [profileRes, eventsRes, challengeRes] = await Promise.all([
        dbQuery('SELECT * FROM gamification_profiles WHERE user_id = $1 LIMIT 1', [userId]),
        dbQuery('SELECT * FROM gamification_xp_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 12', [userId]),
        dbQuery('SELECT * FROM gamification_challenge_progress WHERE user_id = $1', [userId])
    ]);

    const profile = profileRes.rows[0] || { user_id: userId, xp: 0, level: 1, current_streak: 0, longest_streak: 0 };
    const progressMap = new Map(challengeRes.rows.map((r) => [r.challenge_slug, r]));
    const challenges = CHALLENGES_CATALOG.map((c) => {
        const rec = progressMap.get(c.slug);
        return {
            ...c,
            progress: rec?.progress || 0,
            completed: Boolean(rec?.completed)
        };
    });

    return {
        profile: {
            ...profile,
            badges: evaluateBadges(profile)
        },
        recentEvents: eventsRes.rows,
        challenges
    };
}

export async function awardXpAndStreak({ userId, eventType = 'daily_checkin', xpAmount = 50, description = 'Daily learning check-in', dbQuery = defaultQuery }) {
    await dbQuery(
        `INSERT INTO gamification_profiles (user_id, xp, level, current_streak, longest_streak)
         VALUES ($1, 0, 1, 0, 0)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId]
    );

    const curRes = await dbQuery('SELECT * FROM gamification_profiles WHERE user_id = $1 LIMIT 1', [userId]);
    const cur = curRes.rows[0] || { xp: 0, current_streak: 0, longest_streak: 0, last_active_date: null };

    const todayStr = new Date().toISOString().slice(0, 10);
    const lastDateStr = cur.last_active_date ? new Date(cur.last_active_date).toISOString().slice(0, 10) : null;
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    let nextStreak = Number(cur.current_streak || 0);
    if (lastDateStr === todayStr) {
        nextStreak = Math.max(1, nextStreak);
    } else if (lastDateStr === yesterdayStr) {
        nextStreak += 1;
    } else {
        nextStreak = 1;
    }

    const nextLongest = Math.max(Number(cur.longest_streak || 0), nextStreak);
    const safeXpAdd = Math.max(0, Math.min(2000, Math.round(Number(xpAmount) || 0)));
    const nextXp = Number(cur.xp || 0) + safeXpAdd;
    const nextLevel = calculateLevelFromXp(nextXp);
    const nextBadges = evaluateBadges({ xp: nextXp, longest_streak: nextLongest }).filter((b) => b.unlocked).map((b) => b.id);

    const updatedRes = await dbQuery(
        `UPDATE gamification_profiles
         SET xp = $2,
             level = $3,
             current_streak = $4,
             longest_streak = $5,
             last_active_date = $6::date,
             badges = $7::jsonb,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, nextXp, nextLevel, nextStreak, nextLongest, todayStr, JSON.stringify(nextBadges)]
    );

    if (safeXpAdd > 0) {
        await dbQuery(
            `INSERT INTO gamification_xp_events (user_id, event_type, xp_awarded, description)
             VALUES ($1, $2, $3, $4)`,
            [userId, eventType, safeXpAdd, description]
        );
    }

    return updatedRes.rows[0];
}

export async function getGamificationLeaderboard(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT gp.user_id, u.name, gp.xp, gp.level, gp.current_streak, gp.longest_streak
         FROM gamification_profiles gp
         INNER JOIN users u ON u.id = gp.user_id
         WHERE u.role = 'student'
         ORDER BY gp.xp DESC, gp.longest_streak DESC, u.name ASC
         LIMIT 25`
    ).catch(() => ({ rows: [] }));
    return res.rows;
}
