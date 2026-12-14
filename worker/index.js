// The game's Cloudflare Worker (wrangler.jsonc): it serves the built game
// (dist/, the ASSETS binding) and takes bug reports from the game's Bug
// button (POST /api/bug-report), filing each as a GitHub issue on the repo,
// labelled "bug-report", with the full report attached so it can be replayed.
//
// Setup (once, in the Cloudflare dashboard: the Worker -> Settings ->
// Variables and Secrets):
//   GITHUB_TOKEN  (secret)    a fine-grained GitHub token with Issues: read and
//                             write on the repo, nothing else
//   GITHUB_REPO   (variable)  e.g. k0ik/Dungeonball26 (the default below)
// Without the token, reports are refused (the game then copies the report to
// the clipboard instead).

const MAX_BYTES = 120_000; // a report is a few tens of kB; GitHub caps an issue body at 65,536 characters
const RECENT = new Map(); // ip -> last report time (a little guard against floods, per isolate)

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/bug-report') {
      if (request.method === 'OPTIONS') return new Response(null, { headers: cors() });
      if (request.method !== 'POST') return json({ error: 'POST a report' }, 405);
      return fileReport(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};

async function fileReport(request, env) {
  if (!env.GITHUB_TOKEN) return json({ error: 'bug reports are not set up (no GITHUB_TOKEN)' }, 503);
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const now = Date.now();
  if (now - (RECENT.get(ip) ?? 0) < 20_000) return json({ error: 'one report every 20 seconds, please' }, 429);
  const body = await request.text();
  if (body.length > MAX_BYTES) return json({ error: 'report too large' }, 413);
  let report;
  try {
    report = JSON.parse(body);
  } catch {
    return json({ error: 'not JSON' }, 400);
  }
  if (report?.kind !== 'dungeonball-bug-report') return json({ error: 'not a Dungeonball bug report' }, 400);
  RECENT.set(ip, now);

  const message = String(report.message ?? '').slice(0, 2000);
  const firstLine = message.split('\n')[0].slice(0, 80);
  const title = `Bug report: ${firstLine || `(no message) on ${report.level ?? 'a level'}`}`;
  const summary = [
    message ? `> ${message.replace(/\n/g, '\n> ')}` : '_(no message)_',
    '',
    `- Level: ${report.level ?? '?'} · phase: ${report.phase ?? '?'} · shots: ${report.shots ?? '?'}`,
    `- Build: ${report.build ?? '?'} · at: ${report.at ?? '?'}`,
    `- Device: ${report.screen ?? '?'} · ${String(report.agent ?? '?').slice(0, 160)}`,
    `- Artifacts: ${(report.cards ?? []).join(', ') || 'none'}`,
    report.lastShot?.offAt ? `- The last shot left its preview at point ${report.lastShot.offAt}` : null,
  ].filter((line) => line !== null).join('\n');
  let raw = JSON.stringify(report);
  const room = 60_000 - summary.length;
  const truncated = raw.length > room;
  if (truncated) raw = raw.slice(0, room);
  const issue = `${summary}\n\n<details><summary>Full report (for replaying)${truncated ? ', truncated' : ''}</summary>\n\n\`\`\`json\n${raw}\n\`\`\`\n</details>\n`;

  const repo = env.GITHUB_REPO || 'k0ik/Dungeonball26';
  const post = (labels) =>
    fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'dungeonball-bug-reports',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title, body: issue, ...(labels ? { labels } : {}) }),
    });
  let res = await post(['bug-report']);
  if (res.status === 422) res = await post(null); // (a label it can't use: file it without)
  if (!res.ok) return json({ error: `GitHub said ${res.status}` }, 502);
  const made = await res.json();
  return json({ ok: true, url: made.html_url });
}

function cors() {
  return { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
}
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...cors() } });
}
