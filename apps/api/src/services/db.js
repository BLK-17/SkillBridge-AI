import '../config/env.js';
import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

const { Pool } = pg;

export function getDbConfig(env = process.env) {
    const configuredMax = Number(env.DB_POOL_MAX);
    const max = Number.isInteger(configuredMax) && configuredMax >= 1 && configuredMax <= 50
        ? configuredMax : env.NODE_ENV === 'production' ? 10 : 5;
    if (env.DATABASE_URL) {
        const dbUrl = new URL(env.DATABASE_URL);
        // Check if internal Render URL (contains -a/ or -a: or .internal)
        const isInternal = dbUrl.hostname.endsWith('.internal') || dbUrl.hostname.endsWith('-a');

        let ssl;
        if (env.DB_SSL === 'true') {
            ssl = { rejectUnauthorized: true, ...(env.DB_CA_CERT ? { ca: env.DB_CA_CERT } : {}) };
        } else if (env.DB_SSL === 'false' || isInternal) {
            ssl = false;
        } else if (dbUrl.hostname.endsWith('.render.com') || ['require', 'verify-ca', 'verify-full'].includes(dbUrl.searchParams.get('sslmode'))) {
            ssl = { rejectUnauthorized: true, ...(env.DB_CA_CERT ? { ca: env.DB_CA_CERT } : {}) };
        } else {
            ssl = false;
        }

        // pg connection-string sslmode can otherwise override the verified TLS object.
        if (ssl) dbUrl.searchParams.delete('sslmode');
        return {
            connectionString: dbUrl.toString(),
            ssl,
            max,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000
        };
    }

    const defaultHost = env.DB_HOST || (env.NODE_ENV === 'production' ? 'postgres' : 'localhost');

    return {
        host: defaultHost,
        port: Number(env.DB_PORT || 5432),
        database: env.DB_NAME || 'skillbridge',
        user: env.DB_USER || 'skillbridge',
        password: env.DB_PASSWORD || 'skillbridge',
        ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: true, ...(env.DB_CA_CERT ? { ca: env.DB_CA_CERT } : {}) } : false,
        max,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000
    };
}

const pool = new Pool(getDbConfig());
// Only explicitly scoped operations share a transaction. Other requests retain
// their normal pool connection, even while an interview is being finalized.
const queryContext = new AsyncLocalStorage();

pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error);
});

export async function query(text, params = []) {
    return (queryContext.getStore() || pool).query(text, params);
}

export function withDatabaseClient(client, work) {
    return queryContext.run(client, work);
}

export async function getClient() {
    return pool.connect();
}

export async function closeDatabase() {
    await pool.end();
}

export { pool };
export default pool;
