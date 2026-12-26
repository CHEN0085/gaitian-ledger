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

  // Offline HTML capsule & Markdown exports succeed cleanly in browser mode (with strict CSP, stage filters, search, print CSS & XSS safety)
  await phone2.handleApi('/api/items', {
    method: 'POST',
    body: { category: 'self', title: '测试转义</script><img src=x>', originDate: '2025-01-01', originQuote: '防注入测试' },
  });
  const capsuleHtml = String(await phone2.exportCapsuleHtml());
  assert.ok(capsuleHtml.includes('约小陈周六吃火锅') && capsuleHtml.includes('data:image/png;base64,'));
  assert.ok(capsuleHtml.includes("Content-Security-Policy") && capsuleHtml.includes("default-src 'none'"));
  assert.ok(capsuleHtml.includes('data-stage="completed"') && capsuleHtml.includes('id="capsule-search"') && capsuleHtml.includes('id="capsule-print"'));
  assert.equal(capsuleHtml.includes('测试转义</script>'), false, 'User input closing script tag must be HTML-escaped');
  assert.ok(capsuleHtml.includes('测试转义&lt;/script&gt;&lt;img src=x&gt;'));
  const mdText = String(await phone2.exportSingleMarkdown());
  assert.ok(mdText.includes('约小陈周六吃火锅') && mdText.includes('已做到'));

  // Commemorative book supports synced paper themes with white @media print override, clickable TOC anchors, and long-word wrapping
  const bookHtml = readFileSync(resolve('public/book.html'), 'utf8');
  assert.ok(bookHtml.includes('html[data-theme="night"]') && bookHtml.includes('remainder_theme_v1'));
  assert.ok(bookHtml.includes('href="#story-') && bookHtml.includes('id="story-'));
  assert.ok(bookHtml.includes('overflow-wrap: anywhere'));
});

test('data-safety hardening: plan/complete intent split, pure-photo completion, strict backup rejection, concurrent writes, and frozen wait span', async (t) => {
  // 1. Desktop SQLite: intent:'plan' must NOT lock presentDate; later intent:'complete' supports pure-photo completion on actual completion day!
  let now = new Date(2026, 11, 20, 10, 0, 0);
  const desktopDir = tempDir(t);
  let store = new RemainderStore(desktopDir, () => now);
  try {
    store.createItem({ category: 'bond', title: '约老周爬山', originDate: '2024-06-01', originQuote: '改天一起去爬山' });
    const created = store.getState().items.find((i) => i.title === '约老周爬山')!;
    store.spark(created.id, { intent: 'plan', firstStepAction: '周五发微信约周六上午集合', presentNote: null });
    const afterPlan = store.getState().items.find((i) => i.id === created.id)!;
    assert.equal(afterPlan.status, 'sparked');
    assert.equal(afterPlan.presentDate, null, 'Plan intent must NOT prematurely lock presentDate');
    assert.equal(afterPlan.presentNote, null);

    // Advance 5 days to actual completion day and complete with ONLY a photo (no text note)
    now = new Date(2026, 11, 25, 18, 0, 0);
    store.spark(created.id, { intent: 'complete', presentNote: null, presentMediaDataUrl: original });
    const afterComplete = store.getState().items.find((i) => i.id === created.id)!;
    assert.equal(afterComplete.presentDate, '2026-12-25');
    assert.equal(afterComplete.presentNote, null);
    assert.ok(afterComplete.presentMediaUrl?.startsWith('/api/media/'));

    // Empty complete (neither text nor photo) must be rejected
    store.createItem({ category: 'self', title: '去体检复查', originDate: '2025-01-01', originQuote: '拖了一年' });
    const second = store.getState().items.find((i) => i.title === '去体检复查')!;
    assert.throws(
      () => store.spark(second.id, { intent: 'complete', firstStepAction: '今天上午完成复查', presentNote: null }),
      { statusCode: 422 }
    );
  } finally {
    store.close();
  }

  // 2. Direction B browser starter samples stay isSample:true when imported to desktop & reopened!
  const vm = await import('node:vm');
  const localStoreCode = readFileSync(resolve('public/local-store.js'), 'utf8');
  const lsCtx: Record<string, unknown> = {
    console, TextEncoder, Buffer, Uint8Array, Uint32Array, DataView, ArrayBuffer,
    crypto: globalThis.crypto, URLSearchParams, Date, Math, JSON, Object, Array, Set, Map,
    String, Number, Boolean, Error, RegExp, Promise,
  };
  lsCtx.globalThis = lsCtx;
  vm.createContext(lsCtx);
  vm.runInContext(localStoreCode, lsCtx);
  const createLocalStore = (lsCtx.GaitianLocalStore as { createLocalStore: (o?: Record<string, unknown>) => Record<string, (...a: unknown[]) => Promise<unknown>> }).createLocalStore;

  const phoneSeeded = createLocalStore({ clock: () => new Date(2026, 11, 25, 12, 0, 0) });
  const seededBundle = JSON.parse(JSON.stringify(await phoneSeeded.exportBackup())) as BackupBundle;
  const desktopDir2 = tempDir(t);
  let store2 = new RemainderStore(desktopDir2, () => new Date(2026, 11, 25, 12, 0, 0));
  try {
    store2.importBackup(seededBundle);
  } finally {
    store2.close();
  }
  store2 = new RemainderStore(desktopDir2, () => new Date(2026, 11, 25, 12, 0, 0));
  try {
    assert.equal(store2.getState().items.filter((i) => i.isSample).length, 3, 'Direction B browser samples must remain samples after desktop reopen');
  } finally {
    store2.close();
  }

  // 3. Browser local-store hardening: no silent quota loss, serialized concurrent writes, strict backup hash/media validation, and pre-restore diff
  const quotaPersistence = {
    isIndexedDb: () => false,
    async readAll() {
      return { meta: { seeded: true, rev: 1, profile: { horizonYears: 15, sleepAndSurvivalHoursPerDay: 9, obligationHoursPerDay: 10, fragmentationTaxPercent: 65, blockHours: 2.5, blocksPerOpus: 220, updatedAt: '2026-12-25T00:00:00.000Z' }, lastBackupAt: null }, items: [], rules: [], media: {} };
    },
    async commit() {
      const qErr = new Error('QuotaExceededError');
      qErr.name = 'QuotaExceededError';
      throw qErr;
    },
  };
  const failingStore = createLocalStore({ clock, persistence: quotaPersistence });
  await assert.rejects(
    () => failingStore.handleApi('/api/items', { method: 'POST', body: { category: 'self', title: '测试满额报错', originDate: '2025', originQuote: '测试' } }),
    (err: { code?: string }) => err.code === 'STORAGE_QUOTA_EXCEEDED'
  );

  // Concurrent 3x creates must ALL persist cleanly without clobbering
  const concStore = createLocalStore({ clock });
  await concStore.getState();
  await Promise.all([
    concStore.handleApi('/api/items', { method: 'POST', body: { category: 'bond', title: '并发事项一', originDate: '2024', originQuote: '一' } }),
    concStore.handleApi('/api/items', { method: 'POST', body: { category: 'bond', title: '并发事项二', originDate: '2024', originQuote: '二' } }),
    concStore.handleApi('/api/items', { method: 'POST', body: { category: 'bond', title: '并发事项三', originDate: '2024', originQuote: '三' } }),
  ]);
  const afterConc = (await concStore.getState()) as LedgerStateResponse;
  assert.equal(afterConc.items.length, 6);

  // Unsigned empty backup & tampered/missing-photo backups MUST be rejected without touching existing items
  await assert.rejects(
    () => concStore.importBackup({ schemaVersion: 1, exportedAt: '2026-12-25T00:00:00.000Z', profile: afterConc.profile, items: [], rules: [], mediaBlobs: {} }),
    (err: { code?: string }) => err.code === 'INVALID_BACKUP'
  );
  const badHashBundle = { ...seededBundle, bundleHash: '0'.repeat(64) };
  await assert.rejects(
    () => concStore.importBackup(badHashBundle),
    (err: { code?: string }) => err.code === 'INVALID_BACKUP'
  );
  assert.equal(((await concStore.getState()) as LedgerStateResponse).items.length, 6);

  // Pre-restore diff accurately counts removed personal records
  const diff = (await concStore.previewBackupImport(seededBundle)) as Record<string, number>;
  assert.equal(diff.incomingCount, 3);
  assert.equal(diff.removedPersonalCount, 3);

  // 4. Frontend frozen wait-span & milestone search regression
  const appCode = readFileSync(resolve('public/app.js'), 'utf8');
  const appEls = new Map<string, Record<string, unknown>>();
  const getEl = (id: string) => {
    if (!appEls.has(id)) {
      appEls.set(id, { value: '', textContent: '', innerHTML: '', style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, addEventListener() {} });
    }
    return appEls.get(id)!;
  };
  const appCtx = {
    document: { getElementById: getEl, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    console, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
  };
  vm.createContext(appCtx);
  vm.runInContext(appCode.slice(0, appCode.lastIndexOf('boot();')), appCtx);

  const frozenCompleted = JSON.parse(String(vm.runInContext(
    `JSON.stringify(getEffectiveWaitSpan({ originDate: '2026-12-01', status: 'sparked', presentDate: '2026-12-20', presentNote: '已做完', elapsedDays: 120 }, '2027-04-01'))`,
    appCtx
  ))) as { days: number; isApprox: boolean };
  assert.equal(frozenCompleted.days, 19, 'Completed wait span must stay frozen at originDate -> presentDate');

  const msSearch = JSON.parse(String(vm.runInContext(
    `JSON.stringify(filterAndSortItems([{ id: 'm1', title: '旧琴', category: 'self', status: 'sparked', originDate: '2023', elapsedDays: 900, originQuote: '改天练', presentNote: '开始了', milestones: [{ date: '2026-12-25', note: '今天弹会了肖邦夜曲' }] }], 'all', '肖邦夜曲', 'overdue').map(i => i.id))`,
    appCtx
  ))) as string[];
  assert.deepEqual(msSearch, ['m1'], 'Search must match milestone notes');
});

test('codex-review blocking regressions: type-strict restore, preview rev conflict, stale plan guard, static privacy lock, milestone/local-date span, missing-blob guard, and near-16MiB v1 restore', async (t) => {
  const vm = await import('node:vm');
  const localStoreCode = readFileSync(resolve('public/local-store.js'), 'utf8');
  const lsCtx: Record<string, unknown> = {
    console, TextEncoder, Buffer, Uint8Array, Uint32Array, DataView, ArrayBuffer,
    crypto: globalThis.crypto, URLSearchParams, Date, Math, JSON, Object, Array, Set, Map,
    String, Number, Boolean, Error, RegExp, Promise,
  };
  lsCtx.globalThis = lsCtx;
  vm.createContext(lsCtx);
  vm.runInContext(localStoreCode, lsCtx);
  const createLocalStore = (lsCtx.GaitianLocalStore as { createLocalStore: (o?: Record<string, unknown>) => Record<string, (...a: unknown[]) => Promise<unknown>> }).createLocalStore;

  const fixedClock = () => new Date(2026, 11, 25, 12, 0, 0);
  const storeA = createLocalStore({ clock: fixedClock });
  await storeA.handleApi('/api/items', { method: 'POST', body: { category: 'bond', title: '我的原记录', originDate: '2024', originQuote: '保留住' } });
  const goodBundle = JSON.parse(JSON.stringify(await storeA.exportBackup())) as BackupBundle;

  // 1. BLOCK #1: Numeric originDate (2024) with valid recomputed hash MUST be rejected and leave store intact!
  const numericPayload = JSON.parse(JSON.stringify(goodBundle)) as Record<string, unknown>;
  delete numericPayload.bundleHash;
  ((numericPayload.items as Array<Record<string, unknown>>)[3]).originDate = 2024;
  ((numericPayload.items as Array<Record<string, unknown>>)[3]).originDatePrecision = 'year';
  const numericBundle = { ...numericPayload, bundleHash: hash(canonicalJson(numericPayload)) };
  await assert.rejects(() => storeA.previewBackupImport(numericBundle), (e: { code?: string }) => e.code === 'INVALID_BACKUP');
  await assert.rejects(() => storeA.importBackup(numericBundle), (e: { code?: string }) => e.code === 'INVALID_BACKUP');
  assert.equal(((await storeA.getState()) as LedgerStateResponse).items.length, 4, 'Store must stay intact after rejected numeric-date backup');

  // Missing photo blob with valid recomputed hash MUST be rejected and leave store intact
  const missingBlobPayload = JSON.parse(JSON.stringify(goodBundle)) as Record<string, unknown>;
  delete missingBlobPayload.bundleHash;
  const firstBlobKey = Object.keys(missingBlobPayload.mediaBlobs as Record<string, unknown>)[0];
  delete (missingBlobPayload.mediaBlobs as Record<string, unknown>)[firstBlobKey];
  const missingBlobBundle = { ...missingBlobPayload, bundleHash: hash(canonicalJson(missingBlobPayload)) };
  await assert.rejects(() => storeA.importBackup(missingBlobBundle), (e: { code?: string }) => e.code === 'INVALID_BACKUP');
  assert.equal(((await storeA.getState()) as LedgerStateResponse).items.length, 4);

  // 2. BLOCK #2: Preview-to-confirm rev pinning prevents clobbering concurrent changes made after preview!
  const preview = (await storeA.previewBackupImport(goodBundle)) as { expectedRev: number };
  assert.equal(typeof preview.expectedRev, 'number');
  await storeA.handleApi('/api/items', { method: 'POST', body: { category: 'self', title: '预览后新增的记录', originDate: '2025', originQuote: '不能被旧恢复抹掉' } });
  await assert.rejects(
    () => storeA.importBackup(goodBundle, { expectedRev: preview.expectedRev }),
    (e: { code?: string }) => e.code === 'WRITE_CONFLICT'
  );
  assert.equal(((await storeA.getState()) as LedgerStateResponse).items.length, 5);

  // 3. BLOCK #3: Stale intent:'plan' MUST NOT erase existing completion note on BOTH browser & desktop stores!
  const mine = ((await storeA.getState()) as LedgerStateResponse).items.find((i) => i.title === '我的原记录')!;
  await storeA.handleApi(`/api/items/${encodeURIComponent(mine.id)}/spark`, {
    method: 'POST',
    body: { intent: 'complete', firstStepAction: '本周六见面吃饭', presentNote: '真的见到了超开心' },
  });
  await assert.rejects(
    () => storeA.handleApi(`/api/items/${encodeURIComponent(mine.id)}/spark`, {
      method: 'POST',
      body: { intent: 'plan', firstStepAction: '过期草稿计划', presentNote: null },
    }),
    (e: { code?: string }) => e.code === 'ALREADY_COMPLETED'
  );
  const stillDone = ((await storeA.getState()) as LedgerStateResponse).items.find((i) => i.id === mine.id)!;
  assert.equal(stillDone.presentNote, '真的见到了超开心');

  const dDir = tempDir(t);
  const dStore = new RemainderStore(dDir, fixedClock);
  try {
    dStore.createItem({ category: 'bond', title: '桌面防覆盖测试', originDate: '2024', originQuote: '测试' });
    const dItem = dStore.getState().items.find((i) => i.title === '桌面防覆盖测试')!;
    dStore.spark(dItem.id, { intent: 'complete', firstStepAction: '今晚给家里打一通电话', presentNote: '打完电话很暖心' });
    assert.throws(
      () => dStore.spark(dItem.id, { intent: 'plan', firstStepAction: '周五晚上再重新约个时间', presentNote: null }),
      { code: 'ALREADY_COMPLETED' }
    );
    assert.equal(dStore.getState().items.find((i) => i.id === dItem.id)!.presentNote, '打完电话很暖心');
  } finally {
    dStore.close();
  }

  // 4. BLOCK #8: True stripped v1 backup at exact 16 MiB cap succeeds & 16 MiB + 1 byte fails on browser local-store!
  const bigDir = tempDir(t);
  const bigStore = new RemainderStore(bigDir, fixedClock);
  let baseV1Payload: Record<string, unknown>;
  try {
    bigStore.deleteSamples();
    bigStore.createItem({ category: 'self', title: '超长回忆测试', originDate: '2024-01-01', originQuote: 'Q' });
    const raw = bigStore.exportBackup();
    const { bundleHash: _bh, ...rest } = raw;
    // Strip optional v1 default null/empty fields like a real older v1 backup
    const strippedItems = rest.items.map((it) => {
      const cp = { ...it } as Record<string, unknown>;
      delete cp.emotionTag;
      delete cp.confidencePercent;
      delete cp.killCriteria;
      delete cp.milestones;
      return cp;
    });
    baseV1Payload = { ...rest, items: strippedItems };
  } finally {
    bigStore.close();
  }
  const overhead = Buffer.byteLength(
    JSON.stringify({ profile: baseV1Payload.profile, items: baseV1Payload.items, rules: baseV1Payload.rules }),
    'utf8'
  );
  const exactPad = MAX_LEDGER_JSON_BYTES - overhead;
  const makeExactBundle = (padLen: number) => {
    const p = JSON.parse(JSON.stringify(baseV1Payload)) as Record<string, unknown>;
    ((p.items as Array<Record<string, unknown>>)[0]).originQuote = 'Q' + 'x'.repeat(padLen);
    return { ...p, bundleHash: hash(canonicalJson(p)) };
  };
  const phoneNearCap = createLocalStore({ clock: fixedClock });
  const restoredExact = (await phoneNearCap.importBackup(makeExactBundle(exactPad))) as LedgerStateResponse;
  assert.equal(restoredExact.items.length, 1);
  await assert.rejects(
    () => phoneNearCap.importBackup(makeExactBundle(exactPad + 1)),
    (e: { code?: string }) => e.code === 'LEDGER_QUOTA_EXCEEDED'
  );

  // Additional BLOCK #1 strict field & profile checks (non-string firstStepAction, bad profile.blockHours)
  const badStepPayload = JSON.parse(JSON.stringify(goodBundle)) as Record<string, unknown>;
  delete badStepPayload.bundleHash;
  ((badStepPayload.items as Array<Record<string, unknown>>)[1]).firstStepAction = 123;
  const badStepBundle = { ...badStepPayload, bundleHash: hash(canonicalJson(badStepPayload)) };
  await assert.rejects(() => storeA.importBackup(badStepBundle), (e: { code?: string }) => e.code === 'INVALID_BACKUP');

  const badProfPayload = JSON.parse(JSON.stringify(goodBundle)) as Record<string, unknown>;
  delete badProfPayload.bundleHash;
  (badProfPayload.profile as Record<string, unknown>).blockHours = 'bad';
  const badProfBundle = { ...badProfPayload, bundleHash: hash(canonicalJson(badProfPayload)) };
  await assert.rejects(() => storeA.importBackup(badProfBundle), (e: { code?: string }) => e.code === 'INVALID_BACKUP');

  // Additional BLOCK #2 desktop atomic SQLite restore concurrency check (covers rules & profile edits!)
  const fx = await fixture(t);
  const stateResp = await fx.get('/api/state');
  assert.equal(stateResp.status, 200);
  const stateHash = stateResp.headers.get('x-ledger-state-hash');
  assert.ok(stateHash && stateHash.length === 64);
  const desktopBackup = (await (await fx.get('/api/export/backup.json')).json()) as BackupBundle;
  // Mutate rules AFTER preview hash was captured
  await fx.call('/api/rules', rule);
  const conflictResp = await new Promise<{ status: number; text: string }>((resolveReq, rejectReq) => {
    const data = JSON.stringify(desktopBackup);
    const u = new URL('/api/import/backup', fx.base);
    const req = request(u, {
      method: 'POST',
      headers: {
        host: u.host,
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(data),
        'x-expected-state-hash': stateHash!,
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolveReq({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', rejectReq);
    req.end(data);
  });
  assert.equal(conflictResp.status, 409, 'Desktop restore with stale X-Expected-State-Hash must be rejected after rule edit');
  assert.equal(JSON.parse(conflictResp.text).error, 'WRITE_CONFLICT');

  // 5. BLOCK #5 & #6: Static host without GaitianLocalStore MUST NEVER call fetch() or fall through export links; milestone-only receipt displays frozen endDate
  const appCode = readFileSync(resolve('public/app.js'), 'utf8');
  let fetchCalled = 0;
  let lastBackupWritten = false;
  const listeners = new Map<string, Array<(e: unknown) => unknown>>();
  const mockEls = new Map<string, Record<string, unknown>>();
  const getMockEl = (id: string) => {
    if (!mockEls.has(id)) {
      mockEls.set(id, {
        value: '', textContent: '', innerHTML: '', style: {}, dataset: {},
        classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
        addEventListener(ev: string, fn: (e: unknown) => unknown) {
          const k = `${id}:${ev}`;
          if (!listeners.has(k)) listeners.set(k, []);
          listeners.get(k)!.push(fn);
        },
        setAttribute() {},
      });
    }
    return mockEls.get(id)!;
  };
  const staticPrivacyCtx: Record<string, unknown> = {
    window: { location: { protocol: 'https:', hostname: 'chen0085.github.io', search: '', hash: '' }, addEventListener() {} },
    document: { getElementById: getMockEl, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
    localStorage: { getItem: () => null, setItem(k: string) { if (k === 'gaitian_last_backup_at') lastBackupWritten = true; } },
    fetch: () => { fetchCalled++; throw new Error('Network fetch must NOT be called!'); },
    URLSearchParams,
    requestAnimationFrame: () => 0,
    console, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
  };
  vm.createContext(staticPrivacyCtx);
  vm.runInContext(appCode.slice(0, appCode.lastIndexOf('boot();')), staticPrivacyCtx);

  await assert.rejects(
    () => vm.runInContext(`apiRequest('/api/items', { method: 'POST', body: { title: '绝不能发往公网的隐私标题' } })`, staticPrivacyCtx) as Promise<unknown>,
    (e: { code?: string }) => e.code === 'LOCAL_STORE_UNAVAILABLE'
  );
  assert.equal(fetchCalled, 0, 'Static host without local-store.js MUST make zero fetch() calls');

  // Verify export links preventDefault and never record lastBackupAt when local-store.js is missing on static host
  vm.runInContext('bindEvents()', staticPrivacyCtx);
  for (const linkId of ['link-export-backup', 'link-export-capsule', 'link-export-ledger-md']) {
    let prevented = false;
    const fns = listeners.get(`${linkId}:click`) || [];
    assert.ok(fns.length > 0);
    for (const fn of fns) await fn({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true, `${linkId} must preventDefault on static host when local-store is missing`);
  }
  assert.equal(lastBackupWritten, false, 'Backup timestamp must not update when local-store is missing');

  // Milestone-only completed item (presentDate: null) freezes wait span AND receipt settled date at earliest milestone date
  const msDay1 = JSON.parse(String(vm.runInContext(
    `JSON.stringify(getEffectiveWaitSpan({ originDate: '2026-12-01', status: 'slotted', presentDate: null, milestones: [{ date: '2026-12-15', note: '完成' }] }, '2026-12-25'))`,
    staticPrivacyCtx
  ))) as { days: number; endDate: string };
  const msDay2 = JSON.parse(String(vm.runInContext(
    `JSON.stringify(getEffectiveWaitSpan({ originDate: '2026-12-01', status: 'slotted', presentDate: null, milestones: [{ date: '2026-12-15', note: '完成' }] }, '2027-02-01'))`,
    staticPrivacyCtx
  ))) as { days: number; endDate: string };
  assert.equal(msDay1.days, 14);
  assert.equal(msDay2.days, 14);
  assert.equal(msDay2.endDate, '2026-12-15');
  vm.runInContext(
    `appState = { serverToday: '2027-02-01', items: [] }; openReceiptModal({ id: 'ms-rcpt', title: '仅里程碑测试', category: 'self', originDate: '2026-12-01', originQuote: '测试', status: 'slotted', presentDate: null, presentNote: null, milestones: [{ date: '2026-12-15', note: '完成' }], elapsedDays: 62 })`,
    staticPrivacyCtx
  );
  assert.equal(String(getMockEl('rcpt-settled-date').textContent), '已于 2026-12-15 真正做到');

  // Local calendar date from ISO matches runtime local Date (not raw UTC slice)
  const sampleIso = new Date(2026, 11, 26, 1, 5, 0).toISOString();
  const relSpan = JSON.parse(String(vm.runInContext(
    `JSON.stringify(getEffectiveWaitSpan({ originDate: '2026-12-24', status: 'released', releasedAt: ${JSON.stringify(sampleIso)} }, '2026-12-30'))`,
    staticPrivacyCtx
  ))) as { days: number; endDate: string };
  assert.equal(relSpan.endDate, '2026-12-26');
  assert.equal(relSpan.days, 2);
});

test('Milestone 2 UX polish: live invitation preview/edit, completed summary receipt, lightbox stack, event guards, and diptych direct-drag math', async () => {
  const vm = await import('node:vm');
  const appCode = readFileSync(resolve('public/app.js'), 'utf8');
  const mockEls = new Map<string, Record<string, unknown>>();
  const elListeners = new Map<string, Array<(e: unknown) => unknown>>();
  const docListeners = new Map<string, Array<(e: unknown) => unknown>>();
  const winListeners = new Map<string, Array<(e: unknown) => unknown>>();
  const canvasDrawnTexts: string[] = [];
  let createdDownloadCount = 0;

  const makeEl = (id: string) => {
    const classes = new Set<string>(
      ['photo-lightbox-modal', 'receipt-modal', 'tail-end-modal', 'focus-timer-modal', 'diptych-preview-modal', 'receipt-invite-panel', 'receipt-summary-panel', 'receipt-mode-switch', 'pwa-install-row'].includes(id)
        ? ['hidden']
        : []
    );
    const attrs = new Map<string, string>();
    const el: Record<string, unknown> = {
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      isConnected: true,
      style: {} as Record<string, string>,
      dataset: {} as Record<string, string>,
      classList: {
        add(c: string) { classes.add(c); },
        remove(c: string) { classes.delete(c); },
        toggle(c: string, force?: boolean) {
          if (force === undefined) {
            if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          } else if (force) classes.add(c);
          else classes.delete(c);
        },
        contains(c: string) { return classes.has(c); },
      },
      setAttribute(k: string, v: string) { attrs.set(k, String(v)); },
      getAttribute(k: string) { return attrs.get(k) ?? null; },
      removeAttribute(k: string) { attrs.delete(k); },
      addEventListener(ev: string, fn: (e: unknown) => unknown) {
        const key = `${id}:${ev}`;
        if (!elListeners.has(key)) elListeners.set(key, []);
        elListeners.get(key)!.push(fn);
      },
      focus() { docObj.activeElement = el; },
      select() {},
    };
    if (id === 'receipt-export-canvas') {
      el.width = 1080;
      el.height = 1350;
      el.toDataURL = () => 'data:image/png;base64,MOCK';
      el.getContext = () => ({
        fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
        fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {},
        save() {}, restore() {}, translate() {}, rotate() {}, setLineDash() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        measureText: (s: string) => ({ width: Array.from(String(s)).length * 26 }),
        fillText(s: string) { canvasDrawnTexts.push(String(s)); },
      });
    }
    return el;
  };
  const getMockEl = (id: string) => {
    if (!mockEls.has(id)) mockEls.set(id, makeEl(id));
    return mockEls.get(id)!;
  };
  const bodyEl = makeEl('body');
  const appLayoutEl = makeEl('app-layout');
  const historyStack: Array<unknown> = [null];
  let fetchCalled = 0;
  const docObj: Record<string, unknown> = {
    body: bodyEl,
    activeElement: null,
    getElementById: getMockEl,
    querySelectorAll: () => [],
    querySelector: (sel: string) => (sel === '.app-layout' ? appLayoutEl : null),
    createElement(tag: string) {
      return {
        tagName: tag.toUpperCase(),
        href: '',
        download: '',
        click() { if (tag === 'a') createdDownloadCount++; },
        remove() {},
      };
    },
    addEventListener(ev: string, fn: (e: unknown) => unknown) {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev)!.push(fn);
    },
  };
  bodyEl.appendChild = () => {};

  const winObj: Record<string, unknown> = {
    location: { protocol: 'https:', hostname: 'chen0085.github.io', search: '', hash: '', href: 'https://chen0085.github.io/gaitian-ledger/' },
    history: {
      get state() { return historyStack[historyStack.length - 1]; },
      pushState(s: unknown) { historyStack.push(s); },
      back() {
        if (historyStack.length > 1) {
          historyStack.pop();
          for (const fn of winListeners.get('popstate') || []) fn({});
        }
      },
    },
    addEventListener(ev: string, fn: (e: unknown) => unknown) {
      if (!winListeners.has(ev)) winListeners.set(ev, []);
      winListeners.get(ev)!.push(fn);
    },
    matchMedia: () => ({ matches: false }),
    scrollTo() {},
  };

  const ctx: Record<string, unknown> = {
    window: winObj,
    navigator: { onLine: false }, // no clipboard intentionally to test honest fallback!
    document: docObj,
    localStorage: { getItem: () => null, setItem() {} },
    fetch: () => { fetchCalled++; throw new Error('Unexpected fetch while overlay covers drawer'); },
    requestAnimationFrame: (cb: () => void) => { cb(); return 0; },
    console, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
  };
  vm.createContext(ctx);
  vm.runInContext(appCode.slice(0, appCode.lastIndexOf('boot();')), ctx);
  vm.runInContext('bindEvents()', ctx);

  // 1. Live Invitation preview + 6-line dynamic PNG export (zero silent truncation) + empty-body refusal + completed-item date consistency
  vm.runInContext(`appState = { serverToday: '2026-12-25', items: [] };`, ctx);
  const completedInvite = String(vm.runInContext(
    `buildDefaultInvitationBody({ title: '陪爸妈吃顿饭', category: 'kinship', originDate: '2026-12-01', status: 'sparked', presentDate: '2026-12-11', presentNote: '已吃上', elapsedDays: 24 }, '2026-12-25')`,
    ctx
  ));
  assert.ok(completedInvite.includes('2026-12-11') && completedInvite.includes('10 天'), 'Completed invitation must reference span.endDate (2026-12-11), never contradict serverToday');
  assert.equal(completedInvite.includes('到今天（2026-12-25）'), false);

  vm.runInContext(
    `openReceiptModal({ id: 'kin-1', title: '约老友吃火锅', category: 'bond', originDate: '2024-12-25', originQuote: '改天约', status: 'drifting', elapsedDays: 730 }, { initialTab: 'invite' })`,
    ctx
  );
  assert.equal((getMockEl('receipt-invite-panel').classList as { contains: (c: string) => boolean }).contains('hidden'), false);
  assert.equal((getMockEl('receipt-modal').getAttribute as (k: string) => string | null)('aria-labelledby'), 'invite-preview-heading');

  // Empty custom body MUST refuse export & copy instead of silently reverting to default text
  getMockEl('invite-custom-message').value = '   ';
  const prevDownloads = createdDownloadCount;
  for (const fn of elListeners.get('btn-modal-save-invite:click') || []) await fn({});
  assert.equal(createdDownloadCount, prevDownloads, 'Empty invitation message must not export PNG');
  assert.ok(String(getMockEl('toast-banner').textContent).includes('请先写一句邀约正文'));

  for (const fn of elListeners.get('btn-modal-copy-invite-text:click') || []) await fn({});
  assert.ok(String(getMockEl('toast-banner').textContent).includes('请先写一句邀约正文'));

  // 6-line custom invitation message + long title must dynamically expand canvas height (> 1350) and render ALL lines without truncation
  vm.runInContext(
    `openReceiptModal({ id: 'kin-long', title: '带爸妈一起去大理和丽江慢慢住上一周看看苍山洱海顺便拍一套全家福留念', category: 'kinship', originDate: '2024-12-25', originQuote: '改天去', status: 'drifting', elapsedDays: 730 }, { initialTab: 'invite' })`,
    ctx
  );
  getMockEl('invite-custom-message').value = '第一行问候\n第二行回忆\n第三行近况\n第四行提议\n第五行地点\n第六行：本周六晚七点老地方见！\n第七行：带好外套别着凉！';
  canvasDrawnTexts.length = 0;
  for (const fn of elListeners.get('btn-modal-save-invite:click') || []) await fn({});
  assert.equal(createdDownloadCount, prevDownloads + 1);
  assert.ok(Number(getMockEl('receipt-export-canvas').height) > 1350, 'Canvas height must expand dynamically for multi-line body and long title');
  assert.ok(canvasDrawnTexts.some((t) => t.includes('带好外套别着凉')), 'Line 7 must not be truncated on exported PNG');
  assert.ok(canvasDrawnTexts.some((t) => t.includes('全家福留念')), 'Long title must expand quote box without ellipsis truncation');

  // Clipboard unavailable MUST NOT falsely report '已复制邀约文字'
  for (const fn of elListeners.get('btn-modal-copy-invite-text:click') || []) await fn({});
  assert.equal(String(getMockEl('toast-banner').textContent).includes('已复制邀约文字'), false);
  assert.ok(String(getMockEl('toast-banner').textContent).includes('手动复制'));

  // Close receipt modal cleanly before next checks
  vm.runInContext('closeTopmostOverlay()', ctx);

  // 2. Completed summary receipt prefers personal completed items, falls back cleanly to samples, and freezes wait spans
  const summaryPersonal = JSON.parse(String(vm.runInContext(`JSON.stringify(buildCompletedSummaryData([
    { id: 's1', isSample: true, title: '示范已完成', category: 'self', originDate: '2022-01-01', status: 'sparked', presentDate: '2026-12-01', presentNote: '示范', elapsedDays: 1800 },
    { id: 'u1', isSample: false, title: '带爸妈去体检', category: 'kinship', originDate: '2026-12-01', status: 'sparked', presentDate: '2026-12-11', presentNote: '顺利查完', elapsedDays: 999 },
    { id: 'u2', isSample: false, title: '约老王聚餐', category: 'bond', originDate: '2026-11-01', status: 'sparked', presentDate: '2026-12-21', presentNote: '聊得很开心', elapsedDays: 999 },
    { id: 'u3', isSample: false, title: '放下的执念', category: 'self', originDate: '2020', status: 'released', releaseNote: '不纠结了', elapsedDays: 2000 },
    { id: 'u4', isSample: false, title: '只是计划未完成', category: 'opus', originDate: '2024', status: 'sparked', firstStepAction: '周末写草稿', presentNote: null, elapsedDays: 500 }
  ], '2027-06-01'))`, ctx))) as { isSamplePreview: boolean; count: number; totalDays: number; releasedCount: number; rows: Array<{ id: string; days: number }> };
  assert.equal(summaryPersonal.isSamplePreview, false);
  assert.equal(summaryPersonal.count, 2);
  assert.equal(summaryPersonal.totalDays, 60);
  assert.equal(summaryPersonal.releasedCount, 1);
  assert.deepEqual(summaryPersonal.rows.map((r) => r.id), ['u2', 'u1']);
  assert.equal(vm.runInContext(`buildCompletedSummaryData([], '2026-12-25')`, ctx), null);

  // 3. Lightbox overlay stack: inert isolation, Shift+Tab focus trap, blocked background delete, and double popstate!
  const triggerBtn = makeEl('fake-zoom-trigger');
  docObj.activeElement = triggerBtn;
  vm.runInContext(`
    appState = { serverToday: '2026-12-25', items: [{ id: 'item-under', title: '带旧照事项', category: 'bond', originDate: '2024', originQuote: '改天约', status: 'drifting', elapsedDays: 500 }] };
    openItemDetail('item-under', 'plan');
    openPhotoLightbox('data:image/png;base64,AAAA', '测试大图');
  `, ctx);
  assert.equal(appLayoutEl.inert, true, 'App shell must be inert while overlay is open');
  assert.equal(getMockEl('detail-drawer-backdrop').inert, true, 'Underlying detail drawer must be inert while lightbox is open');
  assert.equal(getMockEl('photo-lightbox-modal').inert, false, 'Topmost lightbox must stay interactive');

  // Shift+Tab must stay trapped on #btn-close-lightbox; N / '/' must NOT wipe drawer; background delete click MUST be blocked!
  let tabPrevented = false;
  for (const fn of docListeners.get('keydown') || []) {
    fn({ key: 'Tab', shiftKey: true, target: getMockEl('btn-close-lightbox'), preventDefault() { tabPrevented = true; } });
  }
  assert.equal(tabPrevented, true, 'Tab inside lightbox must be trapped');
  assert.equal((docObj.activeElement as { id?: string })?.id, 'btn-close-lightbox');
  for (const key of ['n', 'N', '/']) {
    for (const fn of docListeners.get('keydown') || []) {
      fn({ key, target: getMockEl('btn-close-lightbox'), preventDefault() {} });
    }
  }
  const fakeDeleteBtn = { dataset: { id: 'item-under' }, classList: { add() {}, remove() {} }, textContent: '删除这条记录' };
  for (let click = 0; click < 2; click++) {
    for (const fn of elListeners.get('detail-drawer-body:click') || []) {
      await fn({ target: { closest: (sel: string) => (sel === '.btn-delete-item' ? fakeDeleteBtn : null) } });
    }
  }
  assert.equal(fetchCalled, 0, 'Underlying delete button MUST NOT fire while lightbox covers detail drawer');
  assert.equal(vm.runInContext(`activeDetailItemId`, ctx), 'item-under', 'Shortcut while lightbox is open MUST NOT close detail drawer');
  assert.deepEqual(JSON.parse(String(vm.runInContext(`JSON.stringify(activeWorkbench)`, ctx))), { itemId: 'item-under', mode: 'plan' });

  // First real history.back() closes ONLY lightbox, restores inert=false on drawer, and restores focus; second closes drawer & restores app shell!
  (winObj.history as { back: () => void }).back();
  assert.equal((getMockEl('photo-lightbox-modal').classList as { contains: (c: string) => boolean }).contains('hidden'), true);
  assert.equal(getMockEl('detail-drawer-backdrop').inert, false, 'Detail drawer must become interactive again after lightbox closes');
  assert.equal(vm.runInContext(`activeDetailItemId`, ctx), 'item-under');
  assert.equal((docObj.activeElement as { id?: string })?.id, 'fake-zoom-trigger', 'Focus returns cleanly to underlying trigger button');
  (winObj.history as { back: () => void }).back();
  assert.equal(vm.runInContext(`activeDetailItemId`, ctx), null);
  assert.equal(appLayoutEl.inert, false, 'App shell must be interactive again once all overlays close');

  // 4. Direct-drag pointer events (pointerdown -> pointermove -> pointercancel) and reversed node labels
  const presentLayer = { style: { clipPath: '' } };
  const handle = { style: { left: '' } };
  const range = { value: '50' };
  const fakeFrame = {
    querySelector(sel: string) {
      if (sel === '.diptych-present') return presentLayer;
      if (sel === '.diptych-divider-handle') return handle;
      if (sel === '.diptych-curtain-range') return range;
      return null;
    },
  };
  const fakeStage = {
    closest: (sel: string) => (sel === '.diptych-frame' ? fakeFrame : null),
    getBoundingClientRect: () => ({ left: 100, width: 400 }),
    setPointerCapture() {},
    releasePointerCapture() {},
  };
  for (const fn of elListeners.get('detail-drawer-body:pointerdown') || []) {
    fn({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 50, target: { closest: (sel: string) => (sel === '.diptych-stage.is-draggable' ? fakeStage : null) } });
  }
  for (const fn of elListeners.get('detail-drawer-body:pointermove') || []) {
    fn({ pointerId: 1, clientX: 400, clientY: 50 });
  }
  assert.equal(presentLayer.style.clipPath, 'inset(0 0 0 75%)');
  assert.equal(handle.style.left, '75%');
  assert.equal(range.value, '75');
  for (const fn of elListeners.get('detail-drawer-body:pointercancel') || []) {
    fn({ pointerId: 1 });
  }
  for (const fn of elListeners.get('detail-drawer-body:pointermove') || []) {
    fn({ pointerId: 1, clientX: 120, clientY: 50 });
  }
  assert.equal(range.value, '75', 'Pointermove after pointercancel must not move divider');

  const splitOut = JSON.parse(String(vm.runInContext(`(() => {
    diptychNodeSelection.set('rev-1', { leftKey: 'present', rightKey: 'origin' });
    const revHtml = buildDiptychHtml({ id: 'rev-1', title: '反向节点', category: 'self', originDate: '2024-01-01', originQuote: '旧', originMediaUrl: '/api/media/a.png', status: 'sparked', presentDate: '2026-12-25', presentNote: '新', presentMediaUrl: '/api/media/b.png', milestones: [] });
    return JSON.stringify({ revHtml });
  })()`, ctx))) as { revHtml: string };
  assert.ok(splitOut.revHtml.includes('查看左图') && splitOut.revHtml.includes('查看右图'));
  assert.ok(splitOut.revHtml.includes('<span>左图</span>') && splitOut.revHtml.includes('<span>右图</span>'));

  // 5. Calm offline indicator & non-intrusive beforeinstallprompt PWA install flow
  vm.runInContext(`storageMode = 'browser'; syncConnectivityUi();`, ctx);
  assert.ok(String(getMockEl('privacy-sidebar-text').textContent).includes('离线模式'));
  assert.equal((getMockEl('mobile-offline-pill').classList as { contains: (c: string) => boolean }).contains('hidden'), false);

  let promptCalled = 0;
  let installPrevented = false;
  for (const fn of winListeners.get('beforeinstallprompt') || []) {
    fn({ preventDefault() { installPrevented = true; }, async prompt() { promptCalled++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) });
  }
  assert.equal(installPrevented, true);
  assert.equal((getMockEl('pwa-install-row').classList as { contains: (c: string) => boolean }).contains('hidden'), false);
  for (const fn of elListeners.get('btn-pwa-install:click') || []) await fn({});
  assert.equal(promptCalled, 1);
  assert.equal((getMockEl('pwa-install-row').classList as { contains: (c: string) => boolean }).contains('hidden'), true);
});
