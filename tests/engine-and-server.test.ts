import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { request } from 'node:http';
import { createHash } from 'node:crypto';
import { DEFAULT_QUOTA_PROFILE } from '../src/types.ts';
import type { BackupBundle, LedgerStateResponse, RemainderItem } from '../src/types.ts';
import {
  canonicalJson, computeItemSealHash, computeQuota, computeVerdictHash,
  parseOriginDateAndElapsed, sha256, validateConcreteText,
} from '../src/engine.ts';
import { createRemainderServer, listenRemainderServer } from '../src/server.ts';

const today = '2026-12-25';
const clock = () => new Date('2026-12-25T11:07:36+08:00');
const profile = { ...DEFAULT_QUOTA_PROFILE, updatedAt: clock().toISOString() };
const memory = { category: 'bond', title: '周五约见老朋友', originDate: '2019-12-25', originQuote: '改天再见' };
const slot = {
  firstStepAction: '今晚用十五分钟写下第一版并寄出', killList: '暂停本周所有社交平台推送',
  fearTruth: '我害怕朋友已经忘记我', falsifiableMilestone: '周五之前收到朋友确认的见面时间',
  reviewDueDate: '2027-01-08', acknowledgedRuleIds: [] as string[],
};

test('quota math, saturation and invalid values', () => {
  assert.deepEqual(computeQuota(profile, 1), {
    rawRemainingHoursPerDay: 5, sovereignHoursPerDay: 1.75, sovereignBlocksPerWeek: 4.9,
    totalSovereignBlocks: 3835, totalOpusSlots: 17, occupiedSlots: 1, freeSlots: 16,
    secondsPerBlock: 9000, secondsPerOpus: 1980000,
  });
  const zero = computeQuota({ ...profile, obligationHoursPerDay: 20 }, 2);
  assert.equal(zero.sovereignHoursPerDay, 0);
  assert.equal(zero.totalOpusSlots, 1);
  assert.equal(zero.freeSlots, 0);
  for (const bad of [{ blockHours: 0 }, { blocksPerOpus: -1 }, { fragmentationTaxPercent: 101 },
    { horizonYears: Infinity }, { sleepAndSurvivalHoursPerDay: NaN }]) {
    assert.throws(() => computeQuota({ ...profile, ...bad }, 0), { code: 'INVALID_QUOTA' });
  }
});

test('UTC day differences, Gregorian dates, approximate dates and future boundaries', () => {
  const elapsed = parseOriginDateAndElapsed;
  assert.deepEqual(elapsed('2019-12-25', today), { normalizedDate: '2019-12-25', precision: 'day',
    elapsedDays: 2557, isApproximateElapsed: false });
  assert.equal(elapsed('2024-02-29', '2024-03-01').elapsedDays, 1);
  assert.equal(elapsed('2024-03-09', '2024-03-11').elapsedDays, 2);
  assert.equal(elapsed(today, today).elapsedDays, 0);
  assert.equal(elapsed('2022-04', today).normalizedDate, '2022-04-15');
  assert.equal(elapsed('2022', today).normalizedDate, '2022-07-01');
  for (const date of ['2026-01', '2026']) {
    const d = elapsed(date, '2026-01-03');
    assert.equal(d.isApproximateElapsed, true);
    assert.equal(d.elapsedDays, 0);
    assert.equal(d.precision, date.length === 4 ? 'year' : 'month');
  }
  for (const bad of ['2023-02-29', '1900-02-29', '2026-02-30', '2026-00', '2026-13', '2027', '2027-01',
    '2026-12-26', '2026-1-1', ' 2020', '0000', '0001-01-00', '']) {
    assert.throws(() => elapsed(bad, today), { statusCode: 422, code: 'INVALID_DATE' });
  }
});

test('concrete text catches short slogans and sorted JSON is deterministic', () => {
  for (const slogan of ['以后多努力', '改天再做', '周末有空再整理', '以后要更专注']) {
    const r = validateConcreteText(slogan, '第一步');
    assert.ok(!r.ok && r.flaggedPhrases?.length && r.reason?.includes('waste'));
  }
  assert.equal(validateConcreteText('    写一下   ', '第一步').ok, false);
  assert.equal(validateConcreteText('今晚用15分钟给妈妈写一封信', '第一步').ok, true);
  assert.equal(canonicalJson({ z: [3, { b: 2, a: null }], a: '甲' }), '{"a":"甲","z":[3,{"a":null,"b":2}]}');
});

async function fixture(t: TestContext, fallbackPort = 0) {
  const root = mkdtempSync(resolve('tests', 'ledger-'));
  const dataDir = join(root, 'data');
  const publicDir = join(root, 'static');
  mkdirSync(publicDir);
  writeFileSync(join(publicDir, 'index.html'), '<h1>账本</h1>');
  writeFileSync(join(root, 'secret.html'), 'secret');
  const start = () => createRemainderServer({ dataDir, publicDir, clock });
  let server = start();
  const stop = () => new Promise<void>((done, reject) => server.close(err => err ? reject(err) : done()));
  t.after(async () => {
    if (server.listening) await stop();
    assert.equal(resolve(root, '..'), resolve('tests'));
    rmSync(root, { recursive: true, force: true });
  });
  let port = await listenRemainderServer(server, fallbackPort);
  const base = () => 'http://127.0.0.1:' + port;
  const get = (path: string) => fetch(base() + path);
  const state = async (): Promise<LedgerStateResponse> => {
    const response = await get('/api/state');
    assert.equal(response.status, 200);
    return response.json();
  };
  const call = async (path: string, input?: unknown, method = 'POST', expected = 200, origin = base()) => {
    const response = await fetch(base() + '/api/' + path, { method, headers: { 'Content-Type': 'application/json', origin },
      body: input === undefined ? undefined : JSON.stringify(input) });
    const value = await response.json();
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(value).slice(0, 220));
    if (expected >= 400) {
      assert.equal(typeof value.error, 'string');
      assert.ok(value.message);
      assert.ok(Object.keys(value).every(key => ['error', 'message', 'flaggedPhrases'].includes(key)));
    }
    return value;
  };
  const create = async (patch = {}): Promise<RemainderItem> => (await call('items', { ...memory, ...patch })).items.at(-1);
  return { root, dataDir, port, server, base, get, state, call, create,
    async restart() { await stop(); server = start(); port = await listenRemainderServer(server, 0); } };
}

test('starter cards, media SHA-256, durable sample deletion and rule lifecycle', async t => {
  const f = await fixture(t);
  const s = await f.state();
  assert.equal(s.serverToday, today);
  assert.equal(s.items.length, 3);
  assert.equal(s.rules.length, 2);
  assert.ok(s.items.every(i => i.isSample && i.originMediaUrl) && s.rules.every(r => r.isSample));
  const [kin, opus, self] = s.items;
  assert.equal(kin.elapsedDays, 2557);
  assert.equal(opus.sealHash, computeItemSealHash(opus));
  assert.equal(self.originDatePrecision, 'month');
  assert.ok(self.presentMediaUrl && self.originMediaUrl !== self.presentMediaUrl);
  const card = await f.get(self.presentMediaUrl);
  assert.equal(card.headers.get('content-type'), 'image/svg+xml');
  assert.match(card.headers.get('content-security-policy')!, /sandbox/);
  assert.equal(self.presentMediaUrl, '/api/media/' + sha256(Buffer.from(await card.arrayBuffer())) + '.svg');
  const user = await f.create();
  const rule = (await f.call('rules', { excusePattern: '改天', redFlagSignal: '推迟三次', hardInterceptor: '立即打电话约定时间' })).rules.at(-1);
  await f.call('samples', undefined, 'DELETE');
  await f.restart();
  const after = await f.state();
  assert.deepEqual(after.items, [user]);
  assert.deepEqual(after.rules, [rule]);
  await f.call('rules/' + rule.id, undefined, 'DELETE');
  await f.call('items/' + user.id, undefined, 'DELETE');
  await f.restart();
  assert.equal((await f.state()).items.length, 0);
  assert.equal((await f.state()).rules.length, 0);
});

test('pre-flight, concurrent slot claims, sparse profile shrink, scarcity and lowest free index', async t => {
  const f = await fixture(t);
  const rules = (await f.state()).rules.map(r => r.id);
  const a = await f.create(), b = await f.create(), c = await f.create();
  const claim = (i: RemainderItem) => 'items/' + i.id + '/slot';
  const ready = { ...slot, acknowledgedRuleIds: rules };
  await f.call(claim(a), { ...slot, acknowledgedRuleIds: rules.slice(1) }, 'POST', 422);
  await f.call(claim(a), { ...ready, slotIndex: 1 }, 'POST', 409);
  for (const index of [0, 1.5, 18, null]) await f.call(claim(a), { ...ready, slotIndex: index }, 'POST', 422);
  await f.call(claim(a), { ...ready, slotIndex: 5 });
  await f.call('profile', { blocksPerOpus: 1200 }, 'PUT', 409);
  assert.equal((await f.state()).computation.totalOpusSlots, 17);
  await f.call(claim(a), ready);
  await f.call('profile', { blocksPerOpus: 1200 }, 'PUT');
  const racing = await Promise.all([b, c].map(i => fetch(f.base() + '/api/' + claim(i), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ready),
  })));
  assert.deepEqual(racing.map(r => r.status).sort(), [200, 409]);
  const s = await f.state();
  assert.equal(s.computation.freeSlots, 0);
  assert.deepEqual(s.items.flatMap(i => i.slotIndex ? [i.slotIndex] : []), [1, 2, 3]);
  await f.call('profile', { blocksPerOpus: 3000 }, 'PUT', 409);
  await f.call('profile', { blockHours: 0 }, 'PUT', 422);
  assert.equal((await f.state()).computation.totalOpusSlots, 3);
});

test('sealed commitments allow evidence, chained verdicts and release without rewriting history', async t => {
  const f = await fixture(t);
  await f.call('samples', undefined, 'DELETE');
  const item = await f.create({ title: '见面,喝茶;写信\\读书\n约定' });
  const path = 'items/' + item.id + '/';
  const current = async () => (await f.state()).items[0];
  const vague = await f.call(path + 'spark', { firstStepAction: '以后多努力' }, 'POST', 422);
  assert.ok(vague.flaggedPhrases.includes('以后多'));
  await f.call(path + 'seal', {}, 'POST', 409);
  await f.call(path + 'spark', { firstStepAction: slot.firstStepAction });
  assert.equal((await current()).status, 'sparked');
  await f.call(path + 'slot', slot);
  await f.call(path + 'seal');
  const sealed = await current();
  assert.match(sealed.sealHash!, /^[a-f0-9]{64}$/);
  assert.equal(sealed.sealHash, computeItemSealHash(sealed));
  for (const field of ['title', 'originDate', 'originQuote', 'firstStepAction', 'killList', 'fearTruth',
    'falsifiableMilestone', 'reviewDueDate', 'sealedAt', 'sealHash']) {
    const error = await f.call(path + 'spark', { [field]: '改写了核心承诺' }, 'POST', 409);
    assert.equal(error.error, 'SEAL_IMMUTABLE');
  }
  await f.call(path + 'slot', slot, 'POST', 409);
  await f.call('items/' + item.id, undefined, 'DELETE', 409);
  await f.call(path + 'spark', { presentNote: '朋友已确认', presentDate: today, presentMediaDataUrl: png });
  assert.equal((await current()).status, 'slotted');
  assert.ok((await current()).presentMediaUrl);
  for (const outcome of ['honest_miss', 'fulfilled']) await f.call(path + 'verdicts', { outcome, reflection: '已收到朋友的回信' });
  const [first, second] = (await current()).verdicts;
  assert.equal(first.prevHash, sealed.sealHash);
  assert.equal(first.entryHash, computeVerdictHash(first));
  assert.equal(second.prevHash, first.entryHash);
  assert.equal(second.entryHash, computeVerdictHash(second));
  const ics = await (await f.get('/api/' + path + 'wakeup.ics')).text();
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.split('\r\n').every(line => Buffer.byteLength(line) <= 75 && !line.includes('\n')));
  const unfolded = ics.replaceAll('\r\n ', '');
  assert.ok(unfolded.includes('SUMMARY:【余生账本唤醒】见面\\,喝茶\\;写信\\\\读书\\n约定'));
  for (const text of ['DTSTART;VALUE=DATE:20270108', 'UID:' + item.id + '@remainder.local', 'SHA-256: ' + sealed.sealHash,
    memory.originQuote, slot.fearTruth, slot.falsifiableMilestone]) assert.ok(unfolded.includes(text));
  await f.call(path + 'release', { releaseNote: '已经说清，可以放下了' });
  const released = await current();
  assert.equal(released.status, 'released');
  assert.equal(released.slotIndex, null);
  assert.equal(released.sealHash, sealed.sealHash);
  assert.equal(computeItemSealHash(released), sealed.sealHash);
  assert.deepEqual(released.verdicts, [first, second]);
  assert.equal((await f.state()).computation.occupiedSlots, 0);
});

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';


function rehash(bundle: BackupBundle) {
  const { bundleHash: _, ...payload } = bundle;
  bundle.bundleHash = createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

test('backup restores into a fresh store, verifies blobs and chain even if outer hash is recomputed', async t => {
  const source = await fixture(t), target = await fixture(t);
  await source.call('samples', undefined, 'DELETE');
  const item = await source.create({ originMediaDataUrl: png });
  const path = 'items/' + item.id + '/';
  await source.call(path + 'spark', { firstStepAction: slot.firstStepAction, presentMediaDataUrl: png });
  await source.call(path + 'slot', { ...slot, sealNow: true });
  await source.call(path + 'verdicts', { outcome: 'pivoted', reflection: '改成视频通话' });
  const backup: BackupBundle = await (await source.get('/api/export/backup.json')).json();
  assert.ok(!('elapsedDays' in backup.items[0]));
  const filename = item.originMediaUrl!.split('/').at(-1)!;
  assert.deepEqual(Object.keys(backup.mediaBlobs), [filename]);
  const bytes = Buffer.from(png.split(',')[1], 'base64');
  assert.equal(filename, createHash('sha256').update(bytes).digest('hex') + '.png');
  assert.deepEqual(readdirSync(join(source.dataDir, 'media')).filter(name => name.endsWith('.png')), [filename]);
  const original = await target.state();
  await target.call('import/backup', { ...backup, bundleHash: 'invalid' }, 'POST', 422);
  for (const mutate of [
    (b: BackupBundle) => { b.mediaBlobs[filename].base64 = 'YWJj'; },
    (b: BackupBundle) => { delete b.mediaBlobs[filename]; },
    (b: BackupBundle) => { b.items[0].originMediaUrl = '/api/media/../file.png'; },
    (b: BackupBundle) => { b.items[0].killList = '不再放弃任何东西'; },
    (b: BackupBundle) => { b.items[0].verdicts[0].reflection = '改写'; },
    (b: BackupBundle) => {
      const v = b.items[0].verdicts[0];
      v.prevHash = '0'.repeat(64);
      v.entryHash = computeVerdictHash(v);
    },
    (b: BackupBundle) => { b.items.push(b.items[0]); },
    (b: BackupBundle) => { b.items[0].verdicts = [null as never]; },
  ]) {
    const forged = structuredClone(backup);
    mutate(forged);
    rehash(forged);
    await target.call('import/backup', forged, 'POST', 422);
    assert.deepEqual(await target.state(), original);
  }
  await target.call('import/backup', backup);
  await target.restart();
  assert.deepEqual(await target.state(), await source.state());
  assert.deepEqual(await (await target.get('/api/export/backup.json')).json(), backup);
  const rewritten = structuredClone(backup);
  const changed = rewritten.items[0];
  changed.title = '同一编号下重写承诺';
  changed.sealHash = computeItemSealHash(changed);
  changed.verdicts[0].prevHash = changed.sealHash;
  changed.verdicts[0].entryHash = computeVerdictHash(changed.verdicts[0]);
  rehash(rewritten);
  const conflict = await target.call('import/backup', rewritten, 'POST', 409);
  assert.equal(conflict.error, 'SEAL_IMMUTABLE');
  assert.deepEqual(await target.state(), await source.state());
  const file = join(target.dataDir, 'media', filename);
  assert.deepEqual(readFileSync(file), bytes);
  writeFileSync(file, 'corrupt');
  assert.equal((await target.get('/api/export/backup.json')).status, 409);
  await target.call('import/backup', backup);
  assert.deepEqual(readFileSync(file), bytes);
});

test('capsule inlines media, escapes script termination and executes its actual SHA-256 checker', async t => {
  const f = await fixture(t);
  const hostile = '</script><script>throw new Error("injected")</script>';
  const item = await f.create({ originQuote: hostile, originMediaDataUrl: png });
  const rules = (await f.state()).rules;
  await f.call('items/' + item.id + '/slot', { ...slot, sealNow: true, acknowledgedRuleIds: rules.map(r => r.id) });
  await f.call('items/' + item.id + '/verdicts', { outcome: 'fulfilled', reflection: '我们如约见面了' });
  const html = await (await f.get('/api/export/capsule.html')).text();
  assert.ok(!html.includes(hostile) && !html.includes('/api/media/'));
  assert.ok(html.includes('data:image/svg+xml;base64,') && html.includes(png));
  assert.doesNotMatch(html, /(?:src|href)=["']https?:/i);
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2);
  const state: LedgerStateResponse = JSON.parse(scripts[0][1]);
  assert.equal(state.items.at(-1)!.originQuote, hostile);
  const code = scripts[1][1];
  // Run the exported browser script with a minimal, network-free DOM.
  class Element {
    textContent = '';
    dataset = {};
    style = {};
    onclick?: () => Promise<void>;
    children: Element[] = [];
    append(child: Element) { this.children.push(child); }
    replaceChildren() { this.children = []; }
    setAttribute() {}
  }
  async function verify() {
    const nodes = new Map<string, Element>();
    const querySelector = (selector: string) => {
      if (!nodes.has(selector)) nodes.set(selector, new Element());
      return nodes.get(selector)!;
    };
    querySelector('#ledger').textContent = JSON.stringify(state);
    new Function('document', code)({ querySelector, createElement: () => new Element(), querySelectorAll: () => [] });
    await querySelector('#verify').onclick!();
    return querySelector('#result').textContent;
  }
  assert.match(await verify(), /校验通过：2 道封印，1 条裁决/);
  state.items.at(-1)!.verdicts[0].reflection += 'x';
  assert.match(await verify(), /校验失败/);
  state.items.at(-1)!.verdicts[0].reflection = '我们如约见面了';
  const removed = state.items.at(-1)!.verdicts.pop()!;
  assert.match(await verify(), /裁决链尾/);
  state.items.at(-1)!.verdicts.push(removed);
  state.items[1].originQuote += 'x';
  assert.match(await verify(), /校验失败/);
});

test('a fresh listen(0) is loopback-only, changed calendar day refreshes elapsed days without reseeding', async t => {
  const root = mkdtempSync(resolve('tests', 'ledger-'));
  let now = new Date(2026, 11, 25, 23, 59);
  const server = createRemainderServer({ dataDir: root, publicDir: join(root, 'static'), clock: () => now });
  t.after(async () => {
    await new Promise<void>(done => server.close(() => done()));
    assert.equal(resolve(root, '..'), resolve('tests'));
    rmSync(root, { recursive: true, force: true });
  });
  await new Promise<void>(done => server.listen(0, done));
  const address = server.address();
  assert.ok(address && typeof address === 'object' && address.address === '127.0.0.1');
  const state = async (): Promise<LedgerStateResponse> =>
    (await fetch('http://127.0.0.1:' + address.port + '/api/state')).json();
  const before = await state();
  now = new Date(2026, 11, 26, 0, 1);
  const after = await state();
  assert.equal(after.items[0].elapsedDays, before.items[0].elapsedDays + 1);
  assert.equal(after.items[1].sealHash, before.items[1].sealHash);
  assert.equal(after.items[2].originDate, '2022-04');
});

test('strict loopback, port fallback, host and origin validation, malformed JSON and traversal', async t => {
  const f = await fixture(t);
  const other = await fixture(t, f.port);
  assert.notEqual(other.port, f.port);
  const address = other.server.address();
  assert.ok(address && typeof address === 'object' && address.address === '127.0.0.1');
  assert.equal(await (await f.get('/?v=1')).text(), '<h1>账本</h1>');
  for (const path of ['/%2e%2e%2fsecret.html', '/..%5csecret.html', '/%ZZ', '/api/media/invalid.svg', '/api/nope']) {
    assert.equal((await f.get(path)).status, 404);
  }
  for (const origin of ['http://evil.test', 'null', 'http://localhost:1', f.base() + '.evil.test']) {
    assert.equal((await f.call('items', memory, 'POST', 403, origin)).error, 'FORBIDDEN_ORIGIN');
  }
  await f.call('items', memory, 'POST', 200, 'http://localhost:' + f.port);
  const badHost = await new Promise<number | undefined>((done, reject) => {
    const req = request(f.base() + '/api/items', { method: 'POST', headers: { Host: 'evil.test', Origin: f.base() } },
      res => { res.resume(); done(res.statusCode); });
    req.once('error', reject);
    req.end('{}');
  });
  assert.equal(badHost, 403);
  for (const body of ['null', '{', '[]']) {
    const r = await fetch(f.base() + '/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error, 'INVALID_JSON');
  }
  await f.call('items', { ...memory, originDate: '2027' }, 'POST', 422);
  for (const media of ['data:text/plain;base64,YQ==', 'data:image/png;base64,@@@', 'data:image/gif;base64,']) {
    await f.call('items', { ...memory, originMediaDataUrl: media }, 'POST', 422);
  }
  const big = 'data:image/jpeg;base64,' + Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64');
  await f.call('items', { ...memory, originMediaDataUrl: big }, 'POST', 413);
  const r = await f.call('items', { title: 'x'.repeat(15 * 1024 * 1024) }, 'POST', 413);
  assert.equal(r.error, 'PAYLOAD_TOO_LARGE');
  assert.equal((await f.state()).items.length, 4);
});
