import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { fitWithin } from '../src/bugPictures.js';

const jpeg = (n = 100) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(n, 7)]).toString('base64')}`;
const store = () => {
  const m = new Map();
  return { m, put: async (k, v) => void m.set(k, v), get: async (k) => m.get(k) ?? null };
};
let ip = 0;
async function send(report, env) {
  const real = globalThis.fetch;
  let issue = null;
  globalThis.fetch = async (_url, o) => {
    issue = JSON.parse(o.body);
    return new Response(JSON.stringify({ html_url: 'https://github.com/x/1' }), { status: 201 });
  };
  try {
    const res = await worker.fetch(
      new Request('https://game.test/api/bug-report', {
        method: 'POST',
        headers: { 'cf-connecting-ip': `ip${ip++}` },
        body: JSON.stringify({ kind: 'dungeonball-bug-report', message: 'hello', ...report }),
      }),
      { GITHUB_TOKEN: 't', ...env },
    );
    return { status: res.status, out: await res.json(), issue };
  } finally {
    globalThis.fetch = real;
  }
}

test('a report with pictures: the issue shows them, and the Worker serves them back', async () => {
  const PICTURES = store();
  const { out, issue } = await send({ pictures: [jpeg(), jpeg(1_200_000)] }, { PICTURES });
  assert.equal(out.pictures, 2);
  const urls = [...issue.body.matchAll(/!\[Picture \d\]\((.+?)\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 2);
  assert.ok(!issue.body.includes('base64'), 'the pictures stay out of the replay data');
  const res = await worker.fetch(new Request(urls[0]), { PICTURES });
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal((await res.arrayBuffer()).byteLength, 103);
  const gone = await worker.fetch(new Request(`https://game.test/api/bug-picture/${crypto.randomUUID()}.jpg`), { PICTURES });
  assert.equal(gone.status, 404);
});

test('a report is still filed when its pictures cannot be kept', async () => {
  const none = await send({ pictures: [jpeg()] }, {});
  assert.deepEqual([none.status, none.out.pictures], [200, 0]);
  const broken = await send({ pictures: [jpeg()] }, { PICTURES: { put: async () => { throw new Error('full'); } } });
  assert.deepEqual([broken.status, broken.out.pictures], [200, 0]);
  const html = `data:image/jpeg;base64,${Buffer.from('<script>').toString('base64')}`;
  const PICTURES = store();
  const bad = await send({ pictures: [html, 'data:text/html;base64,AAAA', 5, jpeg()] }, { PICTURES });
  assert.equal(bad.out.pictures, 0, 'only JPEGs, and only the first three');
  assert.equal(PICTURES.m.size, 0);
});

test('a report without pictures is as before', async () => {
  const { status, issue } = await send({}, {});
  assert.equal(status, 200);
  assert.ok(!issue.body.includes('icture'));
});

test('fitWithin: shrinks to the longer side, never enlarges', () => {
  assert.deepEqual(fitWithin(1290, 2796, 2000), { w: 923, h: 2000 });
  assert.deepEqual(fitWithin(300, 200, 2000), { w: 300, h: 200 });
});
