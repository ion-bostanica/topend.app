import fs from 'node:fs';

// The header production sends, read from the service so the two cannot drift apart.
const source = fs.readFileSync(new URL('../../api/src/main/java/app/topend/api/security/SecurityConfig.java', import.meta.url), 'utf8');
const declared = /CONTENT_SECURITY_POLICY\s*=\s*((?:"[^"]*"[\s+]*)+);/.exec(source);
export const POLICY = [...declared[1].matchAll(/"([^"]*)"/g)].map(([, part]) => part).join('');

// Serves the page with that header. Call it before the page opens; the answer reads the violations so far, reloads included.
export async function withPolicy(page) {
  const seen = [];
  await page.exposeFunction('__violated', text => { seen.push(text); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__violated(`${e.violatedDirective}: ${e.blockedURI} ${e.sample}`)));
  await page.route(url => url.pathname === '/' || url.pathname === '/index.html', async route => {
    const response = await route.fetch();
    await route.fulfill({response, headers: {...response.headers(), 'content-security-policy': POLICY}});
  });
  return async () => { await page.evaluate(() => new Promise(ok => setTimeout(ok, 50))); return seen; };
}
