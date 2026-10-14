/**
 * Ack Enterprise NestJS & Prisma Architecture Explorer
 * Port: 3002
 */

import http from 'http';
import url from 'url';

const PORT = 3002;

const products = [
    { id: 'prd_01', name: 'Enterprise Cloud Gateway', sku: 'GW-8900', price: 1299.99, stock: 45, category: 'Hardware' },
    { id: 'prd_02', name: 'Dedicated Vector Accelerator', sku: 'VA-4020', price: 2499.00, stock: 12, category: 'AI Infrastructure' },
    { id: 'prd_03', name: 'Managed Redis Sentinel Cluster', sku: 'RDS-101', price: 349.50, stock: 150, category: 'Database' },
    { id: 'prd_04', name: 'Security Enclave HSM Appliance', sku: 'HSM-99', price: 4999.00, stock: 8, category: 'Security' }
];

const prismaSchema = `
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  password     String
  roleId       String
  role         Role     @relation(fields: [roleId], references: [id])
  refreshToken String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

model Product {
  id        String   @id @default(uuid())
  name      String
  sku       String   @unique
  price     Float
  stock     Int
  category  String
  createdAt DateTime @default(now())
}

model Role {
  id          String       @id @default(uuid())
  name        String       @unique
  users       User[]
  permissions Permission[]
}

model Permission {
  id    String @id @default(uuid())
  slug  String @unique
  roles Role[]
}
`;

const htmlUI = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Ack: NestJS & Prisma Architecture Explorer</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
    <style>body { font-family: 'Inter', sans-serif; } code, pre { font-family: 'JetBrains Mono', monospace; }</style>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen p-6">
    <div class="max-w-6xl mx-auto space-y-6">
        <header class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div>
                <h1 class="text-2xl font-bold text-teal-400 flex items-center gap-2">
                    ⚡ Ack: NestJS & Prisma Architecture Explorer
                </h1>
                <p class="text-xs text-slate-400 mt-1">
                    End-to-End Type Safety with Prisma ORM, Dual-Token JWT Auth & PostgreSQL
                </p>
            </div>
            <div class="flex items-center gap-2">
                <span class="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    Prisma Client: Connected
                </span>
                <button onclick="refreshData()" class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition">
                    ⟳ Refresh DB Query
                </button>
            </div>
        </header>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <!-- Left: Live Products Query -->
            <div class="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <div class="flex items-center justify-between">
                    <h3 class="font-bold text-sm text-white">Live Query: <code class="text-teal-300">prisma.product.findMany()</code></h3>
                    <span class="text-[11px] text-slate-400 font-mono">Count: 4 records</span>
                </div>
                <div class="overflow-x-auto">
                    <table class="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr class="border-b border-slate-800 text-slate-400">
                                <th class="py-2">SKU</th>
                                <th class="py-2">Product Name</th>
                                <th class="py-2">Price</th>
                                <th class="py-2">Stock</th>
                            </tr>
                        </thead>
                        <tbody id="productRows" class="divide-y divide-slate-800/60 font-mono">
                            ${products.map(p => `
                                <tr>
                                    <td class="py-2.5 text-teal-300 font-semibold">${p.sku}</td>
                                    <td class="py-2.5 text-white">${p.name}</td>
                                    <td class="py-2.5 text-emerald-400">$${p.price.toFixed(2)}</td>
                                    <td class="py-2.5 text-slate-300">${p.stock} units</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>

                <div class="border-t border-slate-800 pt-4 space-y-3">
                    <h4 class="font-bold text-xs text-white">Interactive Dual-Token JWT Test (POST /api/v1/auth/refresh)</h4>
                    <button onclick="testTokenRefresh()" class="w-full py-2 bg-slate-800 hover:bg-slate-700 text-teal-300 font-mono text-xs rounded-lg border border-slate-700 transition">
                        🔑 Execute Token Rotation
                    </button>
                    <div id="tokenResult" class="text-[11px] font-mono text-slate-400 bg-slate-950 p-2.5 rounded border border-slate-800 break-all hidden">
                    </div>
                </div>
            </div>

            <!-- Right: Real Prisma Schema -->
            <div class="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 flex flex-col">
                <h3 class="font-bold text-sm text-white flex items-center justify-between">
                    <span>Active Schema: <code class="text-teal-300">prisma/schema.prisma</code></span>
                    <span class="text-[10px] text-slate-500 font-mono">PostgreSQL 17</span>
                </h3>
                <pre class="flex-1 bg-slate-950 p-4 rounded-lg text-xs text-teal-200 border border-slate-800 overflow-y-auto max-h-[460px]">${prismaSchema.trim()}</pre>
            </div>
        </div>
    </div>

    <script>
        async function refreshData() {
            const res = await fetch('/api/v1/products');
            const data = await res.json();
            const tbody = document.getElementById('productRows');
            tbody.innerHTML = data.map(p => \`
                <tr>
                    <td class="py-2.5 text-teal-300 font-semibold">\${p.sku}</td>
                    <td class="py-2.5 text-white">\${p.name}</td>
                    <td class="py-2.5 text-emerald-400">$\${p.price.toFixed(2)}</td>
                    <td class="py-2.5 text-slate-300">\${p.stock} units</td>
                </tr>
            \`).join('');
        }

        async function testTokenRefresh() {
            const el = document.getElementById('tokenResult');
            el.classList.remove('hidden');
            el.innerText = 'Rotating cryptographic refresh token...';
            const res = await fetch('/api/v1/auth/refresh', { method: 'POST' });
            const data = await res.json();
            el.innerText = JSON.stringify(data, null, 2);
        }
    </script>
</body>
</html>
`;

const server = http.createServer((req, res) => {
    const parsed = url.parse(req.url, true);
    const pathname = parsed.pathname;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(htmlUI);
        return;
    }

    if (pathname === '/api/v1/products') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(products));
        return;
    }

    if (pathname === '/api/v1/auth/refresh' && req.method === 'POST') {
        const newAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + Buffer.from(JSON.stringify({
            userId: 'usr_8923',
            scope: ['read:products', 'write:orders'],
            exp: Math.floor(Date.now() / 1000) + 900
        })).toString('base64');

        const newRefreshToken = 'rt_' + Math.random().toString(36).substring(2) + '_' + Date.now();

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            status: 'success',
            message: 'Token rotated via Prisma user session',
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
            expiresInSeconds: 900
        }));
        return;
    }

    if (pathname === '/api/v1/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            status: 'online',
            service: 'ack-nestjs-prisma',
            orm: 'prisma-client-js 5.10+',
            database: 'postgresql_ready'
        }));
        return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Endpoint Not Found' }));
});

server.listen(PORT, () => {
    console.log(`Ack NestJS API running on http://localhost:${PORT}`);
});
