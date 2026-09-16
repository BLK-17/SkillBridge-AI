import pg from 'pg';

const { Pool } = pg;

const isCloudDb = Boolean(process.env.DATABASE_URL) || process.env.DB_SSL === 'true';

const pool = new Pool(
    process.env.DATABASE_URL
        ? {
            connectionString: process.env.DATABASE_URL,
            ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000
        }
        : {
            host: process.env.DB_HOST || 'postgres',
            port: Number(process.env.DB_PORT || 5432),
            database: process.env.DB_NAME || 'skillbridge',
            user: process.env.DB_USER || 'skillbridge',
            password: process.env.DB_PASSWORD || 'skillbridge',
            ssl: isCloudDb ? { rejectUnauthorized: false } : false,
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000
        }
);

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