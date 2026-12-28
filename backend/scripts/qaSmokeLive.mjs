/**
 * Safe read-only deployed-site smoke test (`npm run qa:smoke`).
 * Zero database writes, zero test accounts, zero emails, zero load spikes.
 */
const FRONTEND_URL = (process.env.QA_FRONTEND_URL || 'https://medi-bridge-taupe.vercel.app').replace(/\/+$/, '');
const BACKEND_URL = (process.env.QA_BACKEND_URL || 'https://medibridge-5n0o.onrender.com').replace(/\/+$/, '');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg);
  }
}

async function fetchJson(url, opts = {}) {
  const t0 = Date.now();
  const res = await fetch(url, opts);
  const ms = Date.now() - t0;
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON
  }
  return { res, ms, text, json };
}

async function main() {
  const summary = {
    frontendUrl: FRONTEND_URL,
    backendUrl: BACKEND_URL,
    checks: [],
  };

  // 1. Health & readiness
  const health = await fetchJson(`${BACKEND_URL}/api/health`);
  assert(health.res.status === 200 && health.json?.success === true, `/api/health failed (${health.res.status})`);
  summary.checks.push({ name: 'backend_health', status: 200, ms: health.ms, uptime: health.json?.uptime });

  const ready = await fetchJson(`${BACKEND_URL}/api/health/ready`);
  assert(ready.res.status === 200 && ready.json?.status === 'ready', `/api/health/ready failed (${ready.res.status})`);
  summary.checks.push({ name: 'backend_ready', status: 200, ms: ready.ms });

  // 2. Deployed version (direct Render + Vercel /api proxy)
  const renderCfg = await fetchJson(`${BACKEND_URL}/api/public/config`);
  const vercelCfg = await fetchJson(`${FRONTEND_URL}/api/public/config`);
  assert(renderCfg.res.status === 200 && vercelCfg.res.status === 200, 'Public config check failed');
  summary.checks.push({
    name: 'public_config_version',
    renderAppVersion: renderCfg.json?.data?.appVersion,
    vercelProxyAppVersion: vercelCfg.json?.data?.appVersion,
  });

  // 3. Public endpoints
  for (const path of ['/api/public/stats', '/api/public/impact', '/api/public/impact.csv']) {
    const r = await fetchJson(`${FRONTEND_URL}${path}`);
    assert(r.res.status === 200, `${path} returned ${r.res.status}`);
    summary.checks.push({ name: `public${path}`, status: r.res.status, ms: r.ms });
  }

  // 4. Security headers on both domains, /sw.js no-cache, robots.txt, sitemap.xml
  const feRoot = await fetch(FRONTEND_URL, { method: 'HEAD' });
  assert(feRoot.status === 200, `Frontend root returned ${feRoot.status}`);
  assert(feRoot.headers.get('x-frame-options') === 'DENY', 'Missing frontend X-Frame-Options: DENY');
  assert(feRoot.headers.get('x-content-type-options') === 'nosniff', 'Missing frontend nosniff');
  assert(Boolean(feRoot.headers.get('strict-transport-security')), 'Missing frontend HSTS');

  assert(health.res.headers.get('x-frame-options') === 'DENY', 'Missing backend X-Frame-Options: DENY');
  assert(Boolean(health.res.headers.get('content-security-policy')), 'Missing backend CSP');

  const swRes = await fetch(`${FRONTEND_URL}/sw.js`, { method: 'HEAD' });
  assert(swRes.status === 200, `/sw.js returned ${swRes.status}`);
  assert((swRes.headers.get('cache-control') || '').includes('no-cache'), '/sw.js missing no-cache header');

  const robotsRes = await fetch(`${FRONTEND_URL}/robots.txt`);
  const sitemapRes = await fetch(`${FRONTEND_URL}/sitemap.xml`);
  assert(robotsRes.status === 200 && sitemapRes.status === 200, 'robots.txt or sitemap.xml failed');
  summary.checks.push({ name: 'headers_sw_seo', status: 'PASS' });

  // 5. Unauthenticated admin GETs -> strictly 401 (never 404)
  const adminPaths = [
    '/api/admin/overview',
    '/api/admin/analytics/overview',
    '/api/admin/verification/sla/summary',
    '/api/admin/risk/summary',
    '/api/admin/anomalies/summary',
    '/api/admin/help/stats',
  ];
  for (const p of adminPaths) {
    const r = await fetch(`${BACKEND_URL}${p}`);
    assert(r.status === 401, `Admin unauth ${p} returned ${r.status} (expected 401; 404 indicates old backend)`);
  }
  summary.checks.push({ name: 'admin_unauth_401', count: adminPaths.length, status: 401 });

  // 6. Unauthenticated cron POSTs -> strictly 401
  const cronPaths = [
    '/api/internal/jobs/expiry',
    '/api/internal/jobs/hourly',
    '/api/internal/jobs/daily-digest',
    '/api/internal/jobs/verification-sla',
  ];
  for (const p of cronPaths) {
    const r = await fetch(`${BACKEND_URL}${p}`, { method: 'POST' });
    assert(r.status === 401, `Cron unauth ${p} returned ${r.status} (expected 401)`);
  }
  summary.checks.push({ name: 'cron_unauth_401', count: cronPaths.length, status: 401 });

  // 7. Foreign Origin CSRF/CORS rejection
  const foreignRes = await fetch(`${BACKEND_URL}/api/donations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://evil-attacker.example.com',
    },
    body: '{}',
  });
  const acao = foreignRes.headers.get('access-control-allow-origin');
  assert(foreignRes.status === 403 && (!acao || acao === 'null'), `Foreign Origin returned ${foreignRes.status} acao=${acao}`);
  summary.checks.push({ name: 'foreign_origin_blocked', status: foreignRes.status, acao });

  console.log(JSON.stringify({ ok: true, ...summary }, null, 2));
}

main().catch((err) => {
  console.error('❌ Live smoke test failed:', err.message);
  process.exit(1);
});
