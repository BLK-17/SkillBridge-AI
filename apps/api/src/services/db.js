import pg from 'pg';

const { Pool } = pg;

function getDbConfig() {
    if (process.env.DATABASE_URL) {
        const dbUrl = process.env.DATABASE_URL;
        // Check if internal Render URL (contains -a/ or -a: or .internal)
        const isInternal = dbUrl.includes('-a/') || dbUrl.includes('-a:') || dbUrl.includes('.internal');

        let ssl;
        if (process.env.DB_SSL === 'true') {
            ssl = { rejectUnauthorized: false };
        } else if (process.env.DB_SSL === 'false' || isInternal) {
            ssl = false;
        } else if (dbUrl.includes('render.com') || dbUrl.includes('sslmode=require')) {
            ssl = { rejectUnauthorized: false };
        } else {
            ssl = false;
        }

        return {
            connectionString: dbUrl,
            ssl,
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000
        };
    }

    const defaultHost = process.env.DB_HOST || (process.env.NODE_ENV === 'production' ? 'postgres' : 'localhost');

    return {
        host: defaultHost,
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.DB_NAME || 'skillbridge',
        user: process.env.DB_USER || 'skillbridge',
        password: process.env.DB_PASSWORD || 'skillbridge',
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000
    };
}

const pool = new Pool(getDbConfig());

pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error);
});

export async function query(text, params = []) {
    return pool.query(text, params);
}

export async function getClient() {
    return pool.connect();
}

export async function closeDatabase() {
    await pool.end();
}

export { pool };
export default pool;