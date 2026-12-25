import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { request } from 'node:http';
import { createHash } from 'node:crypto';
import { MAX_LEDGER_JSON_BYTES, RemainderStore } from '../src/db.ts';
import { canonicalJson, computeItemSealHash, validateConcreteText } from '../src/engine.ts';
import { createRemainderServer, listenRemainderServer } from '../src/server.ts';
import type { BackupBundle, LedgerStateResponse, MarkdownExportResult, RemainderItem } from '../src/types.ts';

const clock = () => new Date(2026, 11, 25, 12, 34, 56);
const draft = { title: '寄出第一稿', category: 'opus', originDate: '2024-03-01', originQuote: '想把这段故事写下来' } as const;
const slot = {
  firstStepAction: '今晚写出开头三百字', killList: '暂停每晚的游戏直播', fearTruth: '担心写完后没人愿意看',
  falsifiableMilestone: '周五前收到编辑回信', reviewDueDate: '2027-01-08', acknowledgedRuleIds: [] as string[],
  confidencePercent: 0, killCriteria: '收到三封退稿信就停笔复盘', sealNow: true,
};
const plan = { ...draft, ...slot, emotionTag: 'overwhelm' } as const;
const rule = { excusePattern: '等到放假', redFlagSignal: '连续三天没动笔', hardInterceptor: '睡前写下今天的第一段' };
const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const photo = (bytes: Buffer) => 'data:image/png;base64,' + bytes.toString('base64');
const original = photo(Buffer.from('original'));
const progress = photo(Buffer.from('progress'));
const createPath = '/api/items/create-and-slot';

function tempDir(t: TestContext, beforeCleanup?: () => Promise<void>) {
  const root = mkdtempSync(resolve('tests', 'route-b-'));
  t.after(async () => {
    await beforeCleanup?.();
    assert.equal(resolve(root, '..'), resolve('tests'));
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

async function fixture(t: TestContext) {
  const root = tempDir(t, () => new Promise<void>(done => server.close(() => done())));
  const dataDir = join(root, 'data');
  writeFileSync(join(root, 'book.html'), '<h1>读本</h1>');
  const server = createRemainderServer({ dataDir, publicDir: root, clock });
  const base = 'http://127.0.0.1:' + await listenRemainderServer(server, 0);
  const get = (path: string) => fetch(base + path);
  const send = (path: string, body: object, method = 'POST') => fetch(base + path, {
    method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json; charset=utf-8', Origin: base },
  });
  async function call(path: string, body: object = {}, method = 'POST'): Promise<LedgerStateResponse> {
    const res = await send(path, body, method);
    const value = await res.json();
    assert.equal(res.status, 200, path + ' ' + (value.message ?? ''));
    return value;
  }
  async function reject(path: string, body: object, status: number, code: string, method = 'POST') {
    const res = await send(path, body, method);
    const error = await res.json();
    assert.equal(res.status, status, path + ' ' + error.message);
    assert.equal(error.error, code);
  }
  const state = async (): Promise<LedgerStateResponse> => (await get('/api/state')).json();
  const backup = async (): Promise<BackupBundle> => (await get('/api/export/backup.json')).json();
  await call('/api/samples', {}, 'DELETE');
  return { base, dataDir, get, send, call, reject, state, backup };
}

function resign(bundle: BackupBundle) {
  const { bundleHash: _, ...payload } = bundle;
  return { ...payload, bundleHash: hash(canonicalJson(payload)) };
}

function originalFields(i: BackupBundle['items'][number]) {
  const { id, title, originDate, originQuote, firstStepAction, killList, fearTruth, falsifiableMilestone,
    reviewDueDate, sealedAt } = i;
  return { id, title, originDate, originQuote, firstStepAction, killList, fearTruth, falsifiableMilestone,
    reviewDueDate, sealedAt };
}

test('PATCH edits only drifting drafts, validates origin/date/tag and replaces or clears media', async t => {
  const f = await fixture(t);
  const item = (await f.call('/api/items', { ...draft, originMediaDataUrl: original, emotionTag: 'awkwardness' })).items[0];
  const path = '/api/items/' + item.id;
  assert.equal(item.emotionTag, 'awkwardness');
  await f.reject('/api/items/bad', {}, 404, 'NOT_FOUND', 'PATCH');
  for (const [headers, expected] of [
    [{ 'Content-Type': 'application/jsonp' }, 415],
    [{ 'Content-Type': 'application/json', Origin: 'https://example.org' }, 403],
    [{ 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }, 403],
    [{ 'Content-Type': 'application/json', Host: 'example.org' }, 403],
  ] as const) {
    const status = await new Promise<number | undefined>((done, fail) => {
      const req = request(f.base + path, { method: 'PATCH', headers }, res => { res.resume(); done(res.statusCode); });
      req.on('error', fail);
      req.end(JSON.stringify({ title: '不应写入' }));
    });
    assert.equal(status, expected);
  }
  for (const patch of [{ category: 'other' }, { emotionTag: 'toString' }, { title: '  ' }, { originQuote: null }]) {
    await f.reject(path, patch, 422, 'INVALID_INPUT', 'PATCH');
  }
  await f.reject(path, { originDate: '2026-12-26' }, 422, 'INVALID_DATE', 'PATCH');
  assert.deepEqual((await f.state()).items[0], item);
  const next = (await f.call(path, { category: 'self', title: '  新稿  ', originDate: '2022-05', originQuote: '记得动笔',
    emotionTag: 'low_energy', originMediaDataUrl: progress }, 'PATCH')).items[0];
  assert.equal(next.title, '新稿');
  assert.equal(next.category, 'self');
  assert.equal(next.originQuote, '记得动笔');
  assert.equal(next.originDatePrecision, 'month');
  assert.equal(next.emotionTag, 'low_energy');
  assert.equal(next.originMediaUrl, '/api/media/' + hash('progress') + '.png');
  assert.deepEqual(Object.keys((await f.backup()).mediaBlobs), [hash('progress') + '.png']);
  const cleared = (await f.call(path, { originDate: '2023', originMediaDataUrl: null, emotionTag: null }, 'PATCH')).items[0];
  assert.equal(cleared.originDatePrecision, 'year');
  assert.equal(cleared.originMediaUrl, null);
  assert.equal(cleared.emotionTag, null);
  assert.deepEqual((await f.backup()).mediaBlobs, {});
  await f.reject(path + '/spark', { firstStepAction: slot.firstStepAction, emotionTag: 'bad' }, 422, 'INVALID_INPUT');
  const sparked = await f.call(path + '/spark', { firstStepAction: slot.firstStepAction, emotionTag: 'perfectionism' });
  assert.equal(sparked.items[0].emotionTag, 'perfectionism');
  await f.reject(path, {}, 409, 'ITEM_LOCKED', 'PATCH');
  await f.call(path + '/slot', { ...slot, sealNow: false });
  await f.reject(path, {}, 409, 'ITEM_LOCKED', 'PATCH');
  await f.call(path + '/release', { releaseNote: '已经结束' });
  await f.reject(path, {}, 409, 'ITEM_LOCKED', 'PATCH');
  const sealed = (await f.call(createPath, plan)).items[1];
  await f.reject('/api/items/' + sealed.id, {}, 409, 'SEAL_IMMUTABLE', 'PATCH');
});

test('create-and-slot validates before committing, allocates exact/lowest slots and seals optional fields independently', async t => {
  const f = await fixture(t);
  const rules = (await f.call('/api/rules', rule)).rules;
  const input = { ...plan, originMediaDataUrl: original, acknowledgedRuleIds: rules.map(r => r.id) };
  await f.reject(createPath, { ...input, acknowledgedRuleIds: [] }, 422, 'RULES_NOT_ACKNOWLEDGED');
  await f.reject(createPath, { ...input, killCriteria: '以后多努力' }, 422, 'VAGUE_TEXT');
  await f.reject(createPath, { ...input, reviewDueDate: '2027-02-29' }, 422, 'INVALID_DATE');
  await f.reject(createPath, { ...input, originMediaDataUrl: 'broken' }, 422, 'INVALID_MEDIA');
  for (const value of [-1, 101, 1.2, '60', false]) {
    await f.reject(createPath, { ...input, confidencePercent: value }, 422, 'INVALID_INPUT');
  }
  await f.reject(createPath, { ...input, emotionTag: 'unexpected' }, 422, 'INVALID_INPUT');
  assert.deepEqual((await f.state()).items, []);
  assert.ok(!readdirSync(join(f.dataDir, 'media')).includes(hash('original') + '.png'));
  const first = (await f.call(createPath, { ...input, slotIndex: 3 })).items[0];
  assert.equal(first.slotIndex, 3);
  assert.equal(first.originMediaUrl, '/api/media/' + hash('original') + '.png');
  assert.equal(first.sealHash, hash(canonicalJson({ ...originalFields(first), confidencePercent: 0, killCriteria: slot.killCriteria })));
  await f.reject(createPath, { ...input, slotIndex: 3 }, 409, 'SLOT_TAKEN');
  const second = (await f.call(createPath, { ...input, confidencePercent: 100, killCriteria: ' ' })).items[1];
  assert.equal(second.slotIndex, 1);
  assert.equal(second.killCriteria, null);
  assert.equal(second.sealHash, hash(canonicalJson({ ...originalFields(second), confidencePercent: 100 })));
  const third = (await f.call(createPath, { ...input, confidencePercent: null })).items[2];
  assert.equal(third.slotIndex, 2);
  assert.equal(third.sealHash, hash(canonicalJson({ ...originalFields(third), killCriteria: slot.killCriteria })));
  await f.call('/api/profile', { blocksPerOpus: 1200 }, 'PUT');
  await f.reject(createPath, input, 409, 'NO_FREE_SLOTS');
  assert.equal((await f.state()).items.length, 3);
});

test('media write failure rolls back the inserted row and slot, which can be reclaimed and sealed later', async t => {
  const f = await fixture(t);
  // An existing directory in place of the target file forces an I/O failure after the SQL insert.
  mkdirSync(join(f.dataDir, 'media', hash('original') + '.png'));
  await f.reject(createPath, { ...plan, originMediaDataUrl: original }, 500, 'INTERNAL_ERROR');
  const rolledBack = await f.state();
  assert.deepEqual(rolledBack.items, []);
  assert.equal(rolledBack.computation.occupiedSlots, 0);
  const unsealed = (await f.call(createPath, { ...plan, sealNow: false })).items[0];
  assert.equal(unsealed.slotIndex, 1);
  assert.equal(unsealed.sealHash, null);
  const path = '/api/items/' + unsealed.id;
  await f.reject(path, { title: '改写' }, 409, 'ITEM_LOCKED', 'PATCH');
  await f.call(path + '/milestones', { note: '立据之前记录阶段进展' });
  const sealed = (await f.call(path + '/seal')).items[0];
  assert.equal(sealed.sealHash, computeItemSealHash(sealed));
  assert.equal(sealed.milestones.length, 1);
});

test('v1 raw bundle and SQLite rows hydrate without changing the original ten-field seal or verdict chain', t => {
  const root = tempDir(t);
  const store = new RemainderStore(root, clock);
  let backup: BackupBundle;
  try {
    store.deleteSamples();
    store.createAndSlot({ ...plan, confidencePercent: null, killCriteria: null });
    store.verdict(store.getState().items[0].id, { outcome: 'fulfilled', reflection: '已寄出' });
    backup = store.exportBackup();
  } finally { store.close(); }
  const item = backup.items[0];
  const expected = hash(canonicalJson(originalFields(item)));
  assert.equal(item.sealHash, expected);
  const legacy = structuredClone(backup);
  for (const key of ['emotionTag', 'confidencePercent', 'killCriteria', 'milestones']) Reflect.deleteProperty(legacy.items[0], key);
  const db = new DatabaseSync(join(root, 'remainder.db'));
  try { db.prepare('UPDATE items SET doc = ?').run(JSON.stringify(legacy.items[0])); } finally { db.close(); }
  const reopened = new RemainderStore(root, clock);
  try {
    const hydrated = { ...item, emotionTag: null };
    assert.deepEqual(reopened.exportBackup().items[0], hydrated);
    assert.equal(computeItemSealHash(reopened.getState().items[0]), expected);
    assert.throws(() => reopened.importBackup(legacy), { code: 'INVALID_BACKUP' });
    const signed = resign(legacy);
    reopened.importBackup(signed);
    assert.ok(!Object.hasOwn(signed.items[0], 'milestones'));
    assert.deepEqual(reopened.exportBackup().items[0], hydrated);
  } finally { reopened.close(); }
});

test('milestones preserve append order, dates, sealed fields and verified media across restore', async t => {
  const f = await fixture(t);
  const first = (await f.call('/api/items', draft)).items[0];
  const path = '/api/items/' + first.id;
  const add = path + '/milestones';
  await f.reject(add, { note: '还没开始' }, 409, 'NOT_STARTED');
  await f.call(path + '/spark', { firstStepAction: slot.firstStepAction });
  for (const date of ['2024-02-29', '2026-12-26', '2024-04', '2025-02-29', null]) {
    await f.reject(add, { date, note: '日期越界' }, 422, 'INVALID_DATE');
  }
  await f.reject(add, { note: '  ' }, 422, 'INVALID_INPUT');
  await f.call(add, { note: '  初稿完成  ', mediaDataUrl: progress });
  const history = (await f.call(add, { note: '补录开头', date: draft.originDate })).items[0].milestones;
  assert.deepEqual(history.map(m => [m.date, m.note]), [['2026-12-25', '初稿完成'], [draft.originDate, '补录开头']]);
  assert.equal(history[0].createdAt, clock().toISOString());
  assert.equal(history[1].mediaUrl, null);
  const sealed = (await f.call(createPath, plan)).items[1];
  const sealedPath = '/api/items/' + sealed.id;
  const updated = (await f.call(sealedPath + '/milestones', { note: '找到编辑', mediaDataUrl: progress })).items[1];
  assert.equal(updated.presentDate, null);
  assert.equal(updated.sealHash, sealed.sealHash);
  assert.equal(computeItemSealHash(updated), sealed.sealHash);
  assert.equal(updated.milestones[0].mediaUrl, history[0].mediaUrl);
  const filename = hash('progress') + '.png';
  assert.equal(history[0].mediaUrl, '/api/media/' + filename);
  const backup = await f.backup();
  assert.deepEqual(Object.keys(backup.mediaBlobs), [filename]);
  const target = await fixture(t);
  await target.call('/api/import/backup', backup);
  assert.deepEqual(await target.state(), await f.state());
  assert.deepEqual(await target.backup(), backup);
  const db = new DatabaseSync(join(target.dataDir, 'remainder.db'), { readOnly: true });
  try {
    const row = db.prepare("SELECT json_extract(doc,'$.milestones[0].mediaUrl') AS media FROM items WHERE id=?").get(first.id);
    assert.equal(row?.media, filename);
  } finally { db.close(); }
  const forged = structuredClone(backup);
  forged.mediaBlobs[filename].base64 = 'YWJj';
  await target.reject('/api/import/backup', resign(forged), 422, 'INVALID_BACKUP');
  for (const change of [{ confidencePercent: null }, { killCriteria: '收到两封退稿信就暂停' }]) {
    const changed = structuredClone(backup);
    Object.assign(changed.items[1], change);
    await target.reject('/api/import/backup', resign(changed), 422, 'INVALID_BACKUP');
  }
  for (const change of [{ milestones: null }, { milestones: [null] }, { emotionTag: 'other' },
    { confidencePercent: 101 }, { killCriteria: '改天再说' }]) {
    const changed = structuredClone(backup);
    Object.assign(changed.items[0], change);
    const res = await target.send('/api/import/backup', resign(changed));
    assert.equal(res.status, 422);
    await res.json();
  }
  for (const index of [0, 1]) {
    for (const op of ['edit', 'remove', 'insert']) {
      const changed = structuredClone(backup);
      const list = changed.items[index].milestones;
      if (op === 'edit') list[0].note += '改写';
      if (op === 'remove') list.pop();
      if (op === 'insert') list.unshift({ ...list[0], id: 'inserted' });
      await target.reject('/api/import/backup', resign(changed), 409, 'SEAL_IMMUTABLE');
    }
  }
  for (const patch of [{ note: '' }, { createdAt: '2026-12-25' }, { id: first.id }, { id: history[1].id },
    { mediaUrl: '/api/media/../bad.png' }, { mediaUrl: undefined }, { date: '2021-01-01' }, { date: '2026-12-26' }]) {
    const changed = structuredClone(backup);
    Object.assign(changed.items[0].milestones[0], patch);
    const result = await target.send('/api/import/backup', resign(changed));
    assert.equal(result.status, 422);
    await result.json();
  }
  assert.deepEqual(await target.backup(), backup);
  await f.call(add, { note: '修改了第二稿' });
  await target.call('/api/import/backup', await f.backup());
  await target.call(path + '/release', { releaseNote: '已经结束' });
  await target.reject(add, { note: '不再追加' }, 409, 'RELEASED');
  const released = await target.backup();
  released.items[0].milestones.push({ ...history[0], id: 'extra' });
  await target.reject('/api/import/backup', resign(released), 409, 'SEAL_IMMUTABLE');
  const sparked = await f.call(sealedPath + '/spark', { emotionTag: 'low_energy' });
  assert.equal(sparked.items[1].emotionTag, plan.emotionTag);
  await f.reject(sealedPath + '/spark', { confidencePercent: 42 }, 409, 'SEAL_IMMUTABLE');
});

test('milestone quota counts unique files shared with draft and present photos, and rolls back oversized notes', t => {
  const store = new RemainderStore(tempDir(t), clock);
  try {
    store.deleteSamples();
    store.createAndSlot(plan);
    const id = store.getState().items[0].id;
    const large = (n: number) => photo(Buffer.alloc(8 * 1024 * 1024, n));
    for (let i = 0; i < 12; i++) store.addMilestone(id, { note: '阶段 ' + i, mediaDataUrl: large(i) });
    store.createItem({ ...draft, originMediaDataUrl: large(0) });
    const other = store.getState().items[1].id;
    store.spark(id, { presentMediaDataUrl: large(1) });
    store.addMilestone(id, { note: '重复图片不增加额度', mediaDataUrl: large(0) });
    for (const write of [
      () => store.addMilestone(id, { note: '超出 96 MiB', mediaDataUrl: progress }),
      () => store.updateDraft(other, { originMediaDataUrl: progress }),
      () => store.spark(id, { presentMediaDataUrl: progress }),
    ]) assert.throws(write, { statusCode: 413, code: 'MEDIA_QUOTA_EXCEEDED' });
    assert.throws(() => store.addMilestone(id, { note: 'a'.repeat(MAX_LEDGER_JSON_BYTES) }),
      { statusCode: 413, code: 'LEDGER_QUOTA_EXCEEDED' });
    assert.equal(store.getState().items[0].milestones.length, 13);
    store.updateDraft(other, { originMediaDataUrl: null });
    store.createItem(draft);
    assert.equal(store.getState().items.length, 3);
  } finally { store.close(); }
});

async function exportFixture(t: TestContext) {
  const f = await fixture(t);
  const ruleIds = (await f.call('/api/rules', rule)).rules.map(r => r.id);
  const title = '../第一稿: "标题" \n---\n危险? * [链接]';
  const item = (await f.call(createPath, { ...plan, title, acknowledgedRuleIds: ruleIds, originMediaDataUrl: original })).items[0];
  const path = '/api/items/' + item.id;
  await f.call(path + '/spark', { presentMediaDataUrl: original, presentNote: '写好了开头' });
  await f.call(path + '/milestones', { note: '编辑来信', mediaDataUrl: progress });
  await f.call(path + '/milestones', { note: '补记投稿日', date: '2026-12-20' });
  const result = await f.call(path + '/verdicts', { outcome: 'pivoted', reflection: '改为短篇' });
  return { ...f, item: result.items[0] };
}

test('book, single Markdown and folder exports preserve YAML, relative images, hashes, rules and collision safety', async t => {
  const f = await exportFixture(t);
  const book = await f.get('/book');
  assert.equal(book.status, 200);
  assert.equal(await book.text(), '<h1>读本</h1>');
  const download = await f.get('/api/export/ledger.md');
  assert.equal(download.headers.get('content-type'), 'text/markdown; charset=utf-8');
  assert.equal(download.headers.get('content-disposition'), 'attachment; filename="remainder-ledger.md"');
  const md = await download.text();
  for (const s of ['未来大事名额', '已占 1 个', draft.originQuote, '事情太多，无从下手', slot.firstStepAction, slot.killList,
    slot.fearTruth, slot.falsifiableMilestone, slot.killCriteria, '0%', f.item.sealHash!, '写好了开头', '阶段进展时间轴',
    '编辑来信', '改为短篇', f.item.verdicts[0].entryHash, rule.excusePattern, rule.redFlagSignal, rule.hardInterceptor]) {
    assert.ok(md.includes(s), s);
  }
  assert.ok(md.indexOf('补记投稿日') < md.indexOf('编辑来信'));
  const folder = async (): Promise<MarkdownExportResult> => {
    const res = await f.send('/api/export/markdown', {});
    assert.equal(res.status, 200);
    return res.json();
  };
  const result = await folder();
  const { files, exportDir } = result;
  assert.equal(exportDir, join(f.dataDir, 'exports', 'remainder-markdown-20261225-123456'));
  assert.ok((await folder()).exportDir.startsWith(exportDir + '-'));
  assert.equal(result.fileCount, files.length);
  assert.equal(files.length, 5);
  const read = (name: string) => readFileSync(join(exportDir, name), 'utf8');
  const filename = files.find(n => n.startsWith('01-'))!;
  assert.match(filename, /^01-[\p{L}\p{N}-]+\.md$/u);
  assert.ok(read('00-总览与未来大事名额.md').includes('](' + filename + ')'));
  assert.ok(read('99-我的拖延自查表.md').includes(rule.hardInterceptor));
  const doc = read(filename);
  assert.ok(doc.startsWith('---\n'));
  const yaml = doc.split('---\n')[1].trim().split('\n');
  const keys = ['id', 'title', 'status', 'category', 'originDate', 'presentDate', 'slotIndex', 'confidencePercent', 'sealHash'] as const;
  assert.deepEqual(yaml, keys.map(k => k + ': ' + JSON.stringify(f.item[k])));
  assert.equal(doc.match(/!\[.*?\]\(assets\//g)?.length, 3);
  assert.ok(!doc.includes('/api/media/'));
  for (const bytes of ['original', 'progress']) {
    const asset = 'assets/' + hash(bytes) + '.png';
    assert.ok(files.includes(asset) && doc.includes('](' + asset + ')'));
    assert.deepEqual(readFileSync(join(exportDir, asset)), Buffer.from(bytes));
  }
  writeFileSync(join(f.dataDir, 'media', hash('progress') + '.png'), 'bad');
  await f.reject('/api/export/markdown', {}, 409, 'MEDIA_CORRUPT');
  assert.equal(readdirSync(join(f.dataDir, 'exports')).length, 2);
  assert.equal((await f.get('/api/export/capsule.html')).status, 409);
});

async function verifyCapsule(code: string, item: RemainderItem, state: LedgerStateResponse) {
  class Element {
    textContent = '';
    dataset = {};
    style = {};
    onclick?: () => Promise<void>;
    append() {}
    replaceChildren() {}
    setAttribute() {}
  }
  const nodes = new Map<string, Element>();
  function querySelector(selector: string) {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector)!;
  }
  querySelector('#ledger').textContent = JSON.stringify({ ...state, items: [item] });
  new Function('document', code)({ querySelector, createElement: () => new Element(), querySelectorAll: () => [] });
  await querySelector('#verify').onclick!();
  return querySelector('#result').textContent;
}

test('offline capsule inlines milestone images and detects independent confidence and stop-condition changes', async t => {
  const f = await exportFixture(t);
  const res = await f.get('/api/export/capsule.html');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(!html.includes('/api/media/'));
  for (const label of ['剩下的额度 · 离线网页存档', '止损触发线', '立据把握度', '阶段进展时间轴', '已正式放下',
    '我的拖延自查表', '方向有变，清醒调整', '#0F1828', '#B4322A']) assert.ok(html.includes(label));
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  const state: LedgerStateResponse & { mediaAssets?: Record<string, string> } = JSON.parse(scripts[0][1]);
  const item = state.items[0];
  assert.ok(item.originMediaUrl?.startsWith('asset:') && state.mediaAssets?.[item.originMediaUrl.slice(6)] === original);
  assert.ok(item.presentMediaUrl?.startsWith('asset:') && state.mediaAssets?.[item.presentMediaUrl.slice(6)] === original);
  assert.ok(item.milestones[0].mediaUrl?.startsWith('asset:') && state.mediaAssets?.[item.milestones[0].mediaUrl.slice(6)] === progress);
  const verify = (patch: Partial<RemainderItem>) => verifyCapsule(scripts[1][1], { ...item, ...patch }, state);
  assert.equal(await verify({}), '校验通过：1 道封印，1 条裁决。');
  for (const patch of [{ confidencePercent: null }, { confidencePercent: 1 }, { killCriteria: null }, { killCriteria: '换条标准' }]) {
    assert.match(await verify(patch), /^校验失败：/);
  }
});

test('review regressions: unsealed milestone restore guard, sample ownership promotion, near-16MiB v1 backup, and 48x deduplicated capsule', async t => {
  // 1. Unsealed slotted item with milestones cannot have milestones rolled back by pre-milestone backup
  const f1 = await fixture(t);
  const unsealed = (await f1.call(createPath, { ...plan, sealNow: false })).items[0];
  const beforeMs = await f1.backup();
  await f1.call('/api/items/' + unsealed.id + '/milestones', { note: '第一段未封印进度' });
  await f1.reject('/api/import/backup', beforeMs, 409, 'SEAL_IMMUTABLE');
  assert.equal((await f1.state()).items[0].milestones.length, 1);

  // 2. Editing, slotting, releasing, adding verdicts, or reopening legacy modified samples promotes to personal record
  const root2 = tempDir(t);
  let s2 = new RemainderStore(join(root2, 'data'), clock);
  try {
    const [kin, opusSample, selfSample] = s2.getState().items;
    const ruleIds = s2.getState().rules.map(r => r.id);
    s2.updateDraft(kin.id, { title: '我改成自己的真实家庭约定' });
    s2.verdict(opusSample.id, { outcome: 'fulfilled', reflection: '亲自复盘后转为个人记录' });
    s2.release(selfSample.id, { releaseNote: '写下真实告别理由后转为个人记录' });
    s2.deleteSamples();
    const surviving = s2.getState().items.map(i => i.id);
    assert.ok(surviving.includes(kin.id), 'Edited sample must survive DELETE /api/samples');
    assert.ok(surviving.includes(opusSample.id), 'Verdict-updated sample must survive DELETE /api/samples');
    assert.ok(surviving.includes(selfSample.id), 'Released sample must survive DELETE /api/samples');
    assert.equal(surviving.length, 3);

    // Simulate a legacy DB row where a sample had updatedAt !== createdAt while isSample remained true
    const rawDb = new DatabaseSync(join(root2, 'data', 'remainder.db'));
    const legacyDoc = JSON.parse(String(rawDb.prepare('SELECT doc FROM items WHERE id = ?').get(kin.id)!.doc));
    legacyDoc.isSample = true;
    legacyDoc.updatedAt = '2026-12-26T00:00:00.000Z';
    rawDb.prepare('UPDATE items SET doc = ? WHERE id = ?').run(JSON.stringify(legacyDoc), kin.id);
    rawDb.close();
    s2.close();
    s2 = new RemainderStore(join(root2, 'data'), clock);
    s2.deleteSamples();
    assert.ok(s2.getState().items.some(i => i.id === kin.id), 'Legacy modified sample must auto-promote on open');
  } finally { s2.close(); }

  // 3. Near-16 MiB v1 backup without new default fields imports cleanly without LEDGER_QUOTA_EXCEEDED
  const f3 = await fixture(t);
  const v1Item = (await f3.call('/api/items', draft)).items[0];
  const rawBackup = await f3.backup();
  const stripped = {
    ...rawBackup,
    items: rawBackup.items.map(it => {
      const copy: Record<string, unknown> = { ...it };
      delete copy.emotionTag;
      delete copy.confidencePercent;
      delete copy.killCriteria;
      delete copy.milestones;
      return copy as BackupBundle['items'][number];
    }),
  };
  const overhead = Buffer.byteLength(JSON.stringify({ profile: stripped.profile, items: stripped.items, rules: stripped.rules }), 'utf8');
  const pad = MAX_LEDGER_JSON_BYTES - overhead - 1;
  assert.ok(pad > 0);
  stripped.items[0].originQuote += 'a'.repeat(pad);
  assert.equal(
    Buffer.byteLength(JSON.stringify({ profile: stripped.profile, items: stripped.items, rules: stripped.rules }), 'utf8'),
    MAX_LEDGER_JSON_BYTES - 1
  );
  const f3Target = await fixture(t);
  await f3Target.call('/api/import/backup', resign(stripped));
  assert.equal((await f3Target.state()).items[0].id, v1Item.id);

  // 4. 48 milestones sharing the same 8 MiB PNG export into offline capsule cleanly (deduplicated mediaAssets)
  const f4 = await fixture(t);
  const eightMiB = photo(Buffer.alloc(8 * 1024 * 1024, 7));
  const bigItem = (await f4.call(createPath, { ...plan, originMediaDataUrl: eightMiB })).items[0];
  for (let i = 0; i < 48; i++) {
    await f4.call('/api/items/' + bigItem.id + '/milestones', { note: '阶段 ' + i, mediaDataUrl: eightMiB });
  }
  const capRes = await f4.get('/api/export/capsule.html');
  assert.equal(capRes.status, 200);
  const capHtml = await capRes.text();
  assert.ok(capHtml.length < 15 * 1024 * 1024, 'Capsule must deduplicate shared 8 MiB image instead of repeating 48x');
  const capScripts = [...capHtml.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  const capState = JSON.parse(capScripts[0][1]);
  assert.equal(Object.keys(capState.mediaAssets).length, 1);
  assert.equal(capState.items[0].milestones.length, 48);
});

test('frontend regressions: symmetric reverse node span, unsealed due reminder split, and decoupled confidence checkbox', async () => {
  const vm = await import('node:vm');
  const code = readFileSync(resolve('public/app.js'), 'utf8');
  const els = new Map<string, Record<string, unknown>>();
  const getEl = (id: string) => {
    if (!els.has(id)) {
      els.set(id, {
        value: '', textContent: '', innerHTML: '',
        style: {}, dataset: {},
        classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
        addEventListener() {},
      });
    }
    return els.get(id)!;
  };
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [], addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    console,
    setInterval: () => 0,
    clearInterval() {},
    setTimeout: () => 0,
    clearTimeout() {},
  };
  vm.createContext(ctx);
  vm.runInContext(code.slice(0, code.lastIndexOf('boot();')), ctx);

  // Reverse full dates and partial year on right side yield positive symmetric spans with isApprox
  const spanFwd = vm.runInContext(`computePairSpan({ date: '2026-12-20', isApprox: false }, { date: '2026-12-25', isApprox: false })`, ctx);
  const spanRev = vm.runInContext(`computePairSpan({ date: '2026-12-25', isApprox: false }, { date: '2026-12-20', isApprox: false })`, ctx);
  assert.equal(spanFwd.spanDays, 5);
  assert.equal(spanRev.spanDays, 5);
  assert.equal(spanRev.isApprox, false);

  const spanRightPartial = vm.runInContext(`computePairSpan({ date: '2026-12-25', isApprox: false }, { date: '2020', isApprox: true })`, ctx);
  assert.equal(spanRightPartial.spanDays, 2368);
  assert.equal(spanRightPartial.isApprox, true);

  // Unsealed due item renders '去完善并锁定字据' (data-mode="slot") rather than dead verdict workbench
  vm.runInContext(
    `renderTopReminders([{ id: 'u1', title: '未锁占席', status: 'slotted', reviewDueDate: '2026-12-25', sealHash: null, originDate: '2024-01-01', originDatePrecision: 'day', presentDate: null, verdicts: [] }], '2026-12-25')`,
    ctx
  );
  const dueHtml = String(getEl('due-reminder-banner').innerHTML);
  assert.ok(dueHtml.includes('data-mode="slot"') && dueHtml.includes('去完善并锁定字据'));

  // Slot workbench preserves extreme 0% and non-multiple-of-5 (73%) confidence values with min="0" max="100" step="1"
  vm.runInContext(
    `appState = { serverToday: '2026-12-25', computation: { totalOpusSlots: 17 }, rules: [] }; activeWorkbench = { itemId: 'c0', mode: 'slot' };`,
    ctx
  );
  const wbZero = String(
    vm.runInContext(
      `buildWorkbenchHtml({ id: 'c0', status: 'slotted', sealHash: null, slotIndex: 2, confidencePercent: 0, reviewDueDate: '2027-01-08' })`,
      ctx
    )
  );
  assert.ok(wbZero.includes('min="0" max="100" step="1" value="0"'));
  assert.ok(wbZero.includes('enable-conf-chk" checked'));
  const wb73 = String(
    vm.runInContext(
      `buildWorkbenchHtml({ id: 'c0', status: 'slotted', sealHash: null, slotIndex: 2, confidencePercent: 73, reviewDueDate: '2027-01-08' })`,
      ctx
    )
  );
  assert.ok(wb73.includes('value="73"'));
  assert.ok(!code.includes('detailsOpen && rawConf'), 'Confidence submission must be decoupled from <details>.open');

  // Front-door Someday Receipt Machine helpers: date parser, human equivalents, category guess, and clean saved peek
  const parsedExact = vm.runInContext(`parseMachineOriginDate('2019-12-25', '2026-12-25')`, ctx);
  assert.equal(parsedExact.ok, true);
  assert.equal(parsedExact.elapsedDays, 2557);
  assert.equal(parsedExact.isApprox, false);
  const parsedFuture = vm.runInContext(`parseMachineOriginDate('2027-01', '2026-12-25')`, ctx);
  assert.equal(parsedFuture.ok, false);
  const eqLong = vm.runInContext(`buildHumanEquivalents(2557)`, ctx);
  assert.equal(eqLong.length, 3);
  assert.ok(eqLong[0].includes('7.0 圈') && eqLong[2].includes('小猫'));
  const eqZero = vm.runInContext(`buildHumanEquivalents(0)`, ctx);
  assert.equal(eqZero.length, 3);
  assert.equal(vm.runInContext(`guessCategoryFromText('妈，下次回家教我做那道红烧带鱼')`, ctx), 'kinship');
  assert.equal(vm.runInContext(`guessCategoryFromText('等忙完这阵约老友聚一顿饭')`, ctx), 'bond');

  // First-visit front door keeps saved-peek hidden when only sample items exist, and reveals personal items once created
  vm.runInContext(`renderSavedPeek([{ id: 's1', title: '示例', isSample: true, status: 'drifting', elapsedDays: 100 }])`, ctx);
  assert.equal(getEl('machine-saved-peek').innerHTML, '');
  vm.runInContext(`renderSavedPeek([{ id: 'u9', title: '带爸妈看海', isSample: false, status: 'drifting', elapsedDays: 400, isApproximateElapsed: true }])`, ctx);
  assert.ok(String(getEl('machine-saved-peek').innerHTML).includes('带爸妈看海') && String(getEl('machine-saved-peek').innerHTML).includes('约 400 天'));

  // Plan A content engine: scene-tailored receipt breakdown, zero-friction ammunition, 30-sec total bill, and The Tail End math
  const kinProfile = vm.runInContext(`buildSceneReceiptProfile({ title: '教我做红烧带鱼', category: 'kinship', emotionTag: 'waiting_perfect_time', elapsedDays: 2557, status: 'drifting' })`, ctx);
  assert.equal(kinProfile.storeName, '【亲情时间补票处】');
  assert.equal(kinProfile.breakdown.length, 3);
  assert.ok(kinProfile.tailEndNote && kinProfile.tailEndNote.includes('The Tail End'));
  assert.ok(kinProfile.diagnosis.includes('等忙完这阵'));

  const opusProfile = vm.runInContext(`buildSceneReceiptProfile({ title: '发布作品', category: 'opus', emotionTag: 'perfectionism', elapsedDays: 730, status: 'drifting' })`, ctx);
  assert.equal(opusProfile.storeName, '【未竟作品清算台】');
  assert.equal(opusProfile.tailEndNote, null);
  assert.ok(opusProfile.breakdown[0].value.includes('小时'));

  const bondAmmo = vm.runInContext(`buildFulfillAmmunition({ title: '约老友吃饭', category: 'bond', elapsedDays: 1200 })`, ctx);
  assert.equal(bondAmmo.type, 'social');
  assert.equal(bondAmmo.cards.length, 3);

  const selfAmmo = vm.runInContext(`buildFulfillAmmunition({ title: '体检复查', category: 'self', elapsedDays: 365 })`, ctx);
  assert.equal(selfAmmo.type, 'steps');
  assert.equal(selfAmmo.cards.length, 3);

  const bill = vm.runInContext(`buildTotalBillAnalysis([
    { id: '1', title: '陪爸妈吃饭', category: 'kinship', originDate: '2022', elapsedDays: 1638 },
    { id: '2', title: '做自己的作品', category: 'opus', originDate: '2024', elapsedDays: 907 }
  ])`, ctx);
  assert.equal(bill.totalDays, 2545);
  assert.equal(bill.earliestYear, 2022);
  assert.equal(bill.topItem.id, '1');

  const tail = vm.runInContext(`computeTailEndStats(58, 85, 6)`, ctx);
  assert.equal(tail.remainingYears, 27);
  assert.equal(tail.remainingDays, 162);
  assert.ok(tail.passedPercent >= 95);

  // Rule-to-Check guard: EVERY generated defaultConcreteStep and card.step across all 24 prompts, 12 audit items, 15 deck cards, and slogan-heavy inputs MUST pass backend validateConcreteText!
  const allGeneratedSteps = vm.runInContext(`(() => {
    const samples = [];
    for (const [cat, cfg] of Object.entries(SCENE_CONFIG)) {
      for (const p of cfg.prompts) samples.push({ title: p.title, category: cat, elapsedDays: 1000 });
    }
    for (const a of AUDIT_CHECKLIST_ITEMS) samples.push({ title: a.title, category: a.category, elapsedDays: 1000 });
    for (const deck of Object.values(STORY_DECKS)) {
      for (const c of deck) samples.push({ title: c.title, category: c.category, elapsedDays: 1000 });
    }
    samples.push(
      { title: '等这阵子忙完，改天一定约顿饭', category: 'bond', elapsedDays: 1638 },
      { title: '改天有空再以后多努力调整心态', category: 'opus', elapsedDays: 500 },
      { title: '改天', category: 'self', elapsedDays: 100 }
    );
    const out = [];
    for (const s of samples) {
      const ammo = buildFulfillAmmunition(s);
      out.push({ src: s.title, step: ammo.defaultConcreteStep });
      for (const c of ammo.cards) out.push({ src: s.title, step: c.step });
    }
    return out;
  })()`, ctx) as Array<{ src: string; step: string }>;
  assert.ok(allGeneratedSteps.length >= 210);
  for (const entry of allGeneratedSteps) {
    const check = validateConcreteText(entry.step, '第一步');
    assert.equal(check.ok, true, `Generated step failed backend concrete guard for "${entry.src}": "${entry.step}" -> ${check.reason}`);
  }

  // Mature product shell helpers: 3 reflection decks (15 cards), search/filter/sort, and daily almanac positive momentum
  const deckCounts = JSON.parse(String(vm.runInContext(`JSON.stringify(Object.values(STORY_DECKS).map(d => d.length))`, ctx))) as number[];
  assert.deepEqual(deckCounts, [5, 5, 5]);

  // Direction B truthful 3-stage human lifecycle: pending (drifting) -> in_progress (plan set, no presentNote) -> completed (presentNote/photo/milestone) | released
  const sortedAndSearched = JSON.parse(String(vm.runInContext(`JSON.stringify((() => {
    const sampleItems = [
      { id: 'a', title: '带爸妈看海', category: 'kinship', status: 'drifting', originDate: '2022', elapsedDays: 1200, updatedAt: '2026-12-20T00:00:00Z', originQuote: '等放假去' },
      { id: 'b', title: '发布作品初版', category: 'opus', status: 'sparked', originDate: '2024', elapsedDays: 600, updatedAt: '2026-12-25T00:00:00Z', originQuote: '怕做不好', presentNote: '已发出第一版' },
      { id: 'c', title: '旧执念', category: 'self', status: 'released', originDate: '2018', elapsedDays: 3000, updatedAt: '2026-12-24T00:00:00Z', originQuote: '早就不想做了', releaseNote: '已放下' },
      { id: 'd', title: '从 waste 目录打捞余生第一件真正的主权作品', isSample: true, category: 'opus', status: 'slotted', presentDate: null, presentNote: null, firstStepAction: '周末写草稿', originDate: '2023', elapsedDays: 900, updatedAt: '2026-12-23T00:00:00Z', originQuote: '一直没动笔' },
      { id: 'e', title: '约老王吃火锅', category: 'bond', status: 'sparked', presentDate: '2026-12-25', presentNote: null, presentMediaUrl: null, firstStepAction: '周五发微信约周六晚饭', originDate: '2023', elapsedDays: 1100, updatedAt: '2026-12-22T00:00:00Z', originQuote: '改天约' },
    ];
    return {
      stages: sampleItems.map(i => [i.id, getHumanStage(i)]),
      byOverdue: filterAndSortItems(sampleItems, 'all', '', 'overdue').map(i => i.id),
      byUpdated: filterAndSortItems(sampleItems, 'all', '', 'updated').map(i => i.id),
      byOldest: filterAndSortItems(sampleItems, 'all', '', 'oldest').map(i => i.id),
      bySearch: filterAndSortItems(sampleItems, 'all', '第一版', 'overdue').map(i => i.id),
      byStatus: filterAndSortItems(sampleItems, 'released', '', 'overdue').map(i => i.id),
      byActive: filterAndSortItems(sampleItems, 'active', '', 'overdue').map(i => i.id),
      byPending: filterAndSortItems(sampleItems, 'pending', '', 'overdue').map(i => i.id),
      byInProgress: filterAndSortItems(sampleItems, 'in_progress', '', 'overdue').map(i => i.id),
      byDone: filterAndSortItems(sampleItems, 'done', '', 'overdue').map(i => i.id),
      byHistory: filterAndSortItems(sampleItems, 'history', '', 'overdue').map(i => i.id),
      humanSampleTitle: getHumanDisplayItem(sampleItems[3]).title,
    };
  })())`, ctx))) as Record<string, unknown>;
  assert.deepEqual(sortedAndSearched.stages, [
    ['a', 'pending'],
    ['b', 'completed'],
    ['c', 'released'],
    ['d', 'in_progress'],
    ['e', 'in_progress'],
  ]);
  assert.deepEqual(sortedAndSearched.byOverdue, ['a', 'e', 'd', 'b', 'c']);
  assert.deepEqual(sortedAndSearched.byUpdated, ['b', 'c', 'd', 'e', 'a']);
  assert.deepEqual(sortedAndSearched.byOldest, ['c', 'a', 'd', 'e', 'b']);
  assert.deepEqual(sortedAndSearched.bySearch, ['d', 'b']);
  assert.deepEqual(sortedAndSearched.byStatus, ['c']);
  assert.deepEqual(sortedAndSearched.byActive, ['e', 'd', 'a']);
  assert.deepEqual(sortedAndSearched.byPending, ['a']);
  assert.deepEqual(sortedAndSearched.byInProgress, ['e', 'd']);
  assert.deepEqual(sortedAndSearched.byDone, ['b']);
  assert.deepEqual(sortedAndSearched.byHistory, ['b', 'c']);
  assert.equal(String(sortedAndSearched.humanSampleTitle).includes('waste'), false);

  // Rule-to-Check: an in_progress plan (presentNote: null) MUST NOT falsely trigger "已亲手结清"; only genuine completion does!
  vm.runInContext(`renderAlmanacHeader('2026-12-25', [{ id: 'p0', isSample: false, status: 'sparked', firstStepAction: '周末打电话', presentNote: null, elapsedDays: 365 }])`, ctx);
  assert.equal(String(getEl('positive-momentum-pill').textContent), '');

  vm.runInContext(`renderAlmanacHeader('2026-12-25', [{ id: 'p1', isSample: false, status: 'sparked', presentNote: '周末真的见到聊了三小时', elapsedDays: 365 }])`, ctx);
  assert.ok(String(getEl('almanac-date-text').textContent).includes('2026 年 12 月 25 日 · 星期五'));
  assert.ok(String(getEl('positive-momentum-pill').textContent).includes('已亲手结清 1 笔'));
});

test('browser local-store engine (GitHub Pages / PWA mode) lifecycle & desktop SQLite backup interoperability', async (t) => {
  const vm = await import('node:vm');
  const code = readFileSync(resolve('public/local-store.js'), 'utf8');
  const ctx: Record<string, unknown> = {
    console,
    TextEncoder,
    Buffer,
    Uint8Array,
    Uint32Array,
    DataView,
    ArrayBuffer,
    crypto: globalThis.crypto,
    URLSearchParams,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Set,
    Map,
    String,
    Number,
    Boolean,
    Error,
    RegExp,
    Promise,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);

  const api = (ctx.GaitianLocalStore as { createLocalStore: (opts: { clock: () => Date }) => Record<string, (...a: unknown[]) => Promise<unknown>> }).createLocalStore({
    clock,
  });

  // Initial seed provides all 3 human stages cleanly
  const seeded = (await api.getState()) as LedgerStateResponse;
  assert.equal(seeded.serverToday, '2026-12-25');
  assert.equal(seeded.items.length, 3);

  // Full 3-stage lifecycle: create -> schedule plan (in_progress) -> complete with photo -> milestone -> release
  const afterCreate = (await api.handleApi('/api/items', {
    method: 'POST',
    body: { category: 'bond', title: '约小陈周六吃火锅', originDate: '2023', originQuote: '上次毕业聚会说改天再约' },
  })) as LedgerStateResponse;
  const created = afterCreate.items.find((i) => i.title === '约小陈周六吃火锅')!;
  assert.ok(created && created.status === 'drifting' && created.isSample === false);

  const afterPlan = (await api.handleApi(`/api/items/${encodeURIComponent(created.id)}/spark`, {
    method: 'POST',
    body: { firstStepAction: '周五晚上发微信约好周六晚饭时间', presentNote: null },
  })) as LedgerStateResponse;
  const planned = afterPlan.items.find((i) => i.id === created.id)!;
  assert.equal(planned.status, 'sparked');
  assert.equal(planned.presentNote, null);
  assert.equal(planned.presentDate, null);

  const afterComplete = (await api.handleApi(`/api/items/${encodeURIComponent(created.id)}/spark`, {
    method: 'POST',
    body: { presentNote: '周六见到了，聊到打烊特别开心！', presentDate: '2026-12-25', presentMediaDataUrl: original },
  })) as LedgerStateResponse;
  const done = afterComplete.items.find((i) => i.id === created.id)!;
  assert.equal(done.presentNote, '周六见到了，聊到打烊特别开心！');
  assert.ok(done.presentMediaUrl?.startsWith('data:image/png;base64,'));

  const afterMs = (await api.handleApi(`/api/items/${encodeURIComponent(created.id)}/milestones`, {
    method: 'POST',
    body: { date: '2026-12-25', note: '顺手约好了下次爬山', mediaDataUrl: progress },
  })) as LedgerStateResponse;
  assert.equal(afterMs.items.find((i) => i.id === created.id)!.milestones.length, 1);

  const afterClear = (await api.handleApi('/api/samples', { method: 'DELETE' })) as LedgerStateResponse;
  assert.equal(afterClear.items.length, 1);

  // Bidirectional interoperability: Phone Browser Export -> Desktop SQLite Import -> Desktop Export -> Fresh Phone Browser Import!
  const browserBundle = JSON.parse(JSON.stringify(await api.exportBackup())) as BackupBundle;
  assert.equal(browserBundle.schemaVersion, 1);
  assert.equal(Object.keys(browserBundle.mediaBlobs).length, 2);

  const desktopDir = tempDir(t);
  const desktopStore = new RemainderStore(desktopDir, clock);
  let desktopBundle: BackupBundle;
  try {
    desktopStore.importBackup(browserBundle);
    const desktopState = desktopStore.getState();
    assert.equal(desktopState.items.length, 1);
    assert.equal(desktopState.items[0].title, '约小陈周六吃火锅');
    assert.equal(desktopState.items[0].milestones.length, 1);
    desktopBundle = desktopStore.exportBackup();
  } finally {
    desktopStore.close();
  }
  const phone2 = (ctx.GaitianLocalStore as { createLocalStore: (opts: { clock: () => Date }) => Record<string, (...a: unknown[]) => Promise<unknown>> }).createLocalStore({
    clock,
  });
  const importedOnPhone2 = (await phone2.importBackup(desktopBundle)) as LedgerStateResponse;
  assert.equal(importedOnPhone2.items.length, 1);
  assert.equal(importedOnPhone2.items[0].presentNote, '周六见到了，聊到打烊特别开心！');
  assert.ok(importedOnPhone2.items[0].presentMediaUrl?.startsWith('data:image/png;base64,'));

  // Offline HTML capsule & Markdown exports succeed cleanly in browser mode
  const capsuleHtml = String(await phone2.exportCapsuleHtml());
  assert.ok(capsuleHtml.includes('约小陈周六吃火锅') && capsuleHtml.includes('data:image/png;base64,'));
  const mdText = String(await phone2.exportSingleMarkdown());
  assert.ok(mdText.includes('约小陈周六吃火锅') && mdText.includes('已做到'));
});
