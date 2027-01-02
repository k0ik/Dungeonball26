// The game's Cloudflare Worker (wrangler.jsonc): it serves the built game
// (dist/, the ASSETS binding) and takes bug reports from the game's Bug
// button (POST /api/bug-report), filing each as a GitHub issue on the repo,
// labelled "bug-report", with the full report attached so it can be replayed.
//
// Pictures sent with a report are kept in the PICTURES store (Workers KV, made
// by the first deploy) and served back at /api/bug-picture/<id>.jpg, which the
// issue shows. Without the store the report is still filed, without them.
//
// Setup (once, in the Cloudflare dashboard: the Worker -> Settings ->
// Variables and Secrets):
//   GITHUB_TOKEN  (secret)    a fine-grained GitHub token with Issues: read and
//                             write on the repo, nothing else
//   GITHUB_REPO   (variable)  e.g. k0ik/Dungeonball26 (the default below)
// Without the token, reports are refused (the game then copies the report to
// the clipboard instead).

const MAX_BYTES = 120_000; // a report is a few tens of kB; GitHub caps an issue body at 65,536 characters
const MAX_PICTURES = 3; // the player's own, besides the game's one of the last aiming frame (as in CONFIG.bugReport.picture)
const MAX_PICTURE_CHARS = 2_000_000; // each, as base64
const MAX_REQUEST = MAX_BYTES + (MAX_PICTURES + 1) * MAX_PICTURE_CHARS;
const RECENT = new Map(); // ip -> last report time (a little guard against floods, per isolate)

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/bug-report') {
      if (request.method === 'OPTIONS') return new Response(null, { headers: cors() });
      if (request.method !== 'POST') return json({ error: 'POST a report' }, 405);
      return fileReport(request, env);
    }
    const picture = url.pathname.match(/^\/api\/bug-picture\/([0-9a-f-]{36})\.jpg$/);
    if (picture) return showPicture(picture[1], env);
    return env.ASSETS.fetch(request);
  },
};

async function fileReport(request, env) {
  if (!env.GITHUB_TOKEN) return json({ error: 'bug reports are not set up (no GITHUB_TOKEN)' }, 503);
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const now = Date.now();
  if (now - (RECENT.get(ip) ?? 0) < 20_000) return json({ error: 'one report every 20 seconds, please' }, 429);
  if (Number(request.headers.get('content-length')) > MAX_REQUEST) return json({ error: 'report too large' }, 413);
  const body = await request.text();
  if (body.length > MAX_REQUEST) return json({ error: 'report too large' }, 413);
  let report;
  try {
    report = JSON.parse(body);
  } catch {
    return json({ error: 'not JSON' }, 400);
  }
  if (report?.kind !== 'dungeonball-bug-report') return json({ error: 'not a Dungeonball bug report' }, 400);
  const sent = Array.isArray(report.pictures) ? report.pictures.slice(0, MAX_PICTURES) : [];
  const aimSent = report.aimPicture;
  delete report.pictures;
  delete report.aimPicture; // (they'd swamp the replay data)
  let raw = JSON.stringify(report);
  if (raw.length > MAX_BYTES) return json({ error: 'report too large' }, 413);
  RECENT.set(ip, now);
  const origin = new URL(request.url).origin;
  const [pictures, [aimPicture]] = await Promise.all([keepPictures(sent, origin, env), keepPictures(aimSent ? [aimSent] : [], origin, env)]);
  const aim = report.lastShot?.aim;
  const num = (v) => (typeof v === 'number' ? v : '?');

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
    aim ? `- Letting go: in the last moment the drag moved ${num(aim.slipPx)} px and the aim turned ${num(aim.turnDeg)}°; the lift-off guard ${report.lastShot.liftGuard ? 'stepped in' : "didn't step in"}` : null,
    sent.length > pictures.length ? `- Pictures that couldn't be kept: ${sent.length - pictures.length}` : null,
    ...pictures.map((src, i) => `\n![Picture ${i + 1}](${src})`),
    aimPicture ? `\nThe last aiming frame before the last shot (taken by the game; the ring is the finger):\n\n![Last aiming frame](${aimPicture})` : null,
  ].filter((line) => line !== null).join('\n');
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
  return json({ ok: true, url: made.html_url, pictures: pictures.length });
}

/** Store the pictures (JPEG data URLs); returns the addresses of those kept. */
async function keepPictures(sent, origin, env) {
  if (!env.PICTURES) return [];
  const kept = await Promise.all(
    sent.map(async (src) => {
      try {
        const [, data] = String(src).match(/^data:image\/jpeg;base64,(.+)$/s);
        if (data.length > MAX_PICTURE_CHARS) return null;
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null; // (not a JPEG)
        const id = crypto.randomUUID();
        await env.PICTURES.put(id, bytes.buffer);
        return `${origin}/api/bug-picture/${id}.jpg`;
      } catch (e) {
        console.error('bug picture not kept', e);
        return null; // the report matters more
      }
    }),
  );
  return kept.filter(Boolean);
}

async function showPicture(id, env) {
  const data = await env.PICTURES?.get(id, 'arrayBuffer');
  if (!data) return new Response('No such picture', { status: 404 });
  return new Response(data, {
    headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' },
  });
}

function cors() {
  return { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
}
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...cors() } });
}
