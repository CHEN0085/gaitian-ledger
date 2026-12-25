import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { MAX_TOTAL_MEDIA_BYTES, RemainderStore } from '../src/db.ts';
import { canonicalJson } from '../src/engine.ts';
import { createRemainderServer, listenRemainderServer } from '../src/server.ts';
import type { BackupBundle } from '../src/types.ts';

function rehashBundle(bundle: BackupBundle): BackupBundle {
  const { bundleHash: _, ...payload } = bundle;
  return {
    ...payload,
    bundleHash: createHash('sha256').update(canonicalJson(payload)).digest('hex'),
  };
}

test('Windows launcher .cmd is pure ASCII without BOM, strict CRLF without lone CR/LF, and runs from SystemRoot', () => {
  const cmdName = readdirSync('.').find((f) => f.endsWith('.cmd'));
  assert.ok(cmdName, 'Expected launcher .cmd in repository root');
  const cmdPath = resolve(cmdName);
  const raw = readFileSync(cmdPath);

  assert.ok(raw.length > 0);
  // No UTF-8 BOM and pure 7-bit ASCII
  for (let i = 0; i < raw.length; i++) {
    assert.ok(raw[i] <= 0x7f, `Non-ASCII byte 0x${raw[i].toString(16)} at offset ${i}`);
    if (raw[i] === 0x0a) {
      assert.equal(raw[i - 1], 0x0d, `Found bare LF without CR at byte offset ${i}`);
    }
    if (raw[i] === 0x0d) {
      assert.equal(raw[i + 1], 0x0a, `Found lone CR without LF at byte offset ${i}`);
    }
  }

  const probeHook =
    'data:text/javascript,' +
    encodeURIComponent('console.log(JSON.stringify({cwd:process.cwd(),argv:process.argv.slice(1)}));process.exit(0);');
  const env = {
    ...process.env,
    NODE_OPTIONS: `--import=${probeHook}`,
  };
  const cwd = process.env.SystemRoot || 'C:\\Windows';
  const child = spawnSync('cmd.exe', ['/d', '/c', cmdPath], {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 8000,
    windowsHide: true,
  });

  assert.equal(child.status, 0);
  assert.equal((child.stderr || '').trim(), '');
  const parsed = JSON.parse(child.stdout.trim());
  assert.equal(resolve(parsed.cwd).toLowerCase(), resolve('.').toLowerCase());
  assert.equal(resolve(parsed.argv[0]).toLowerCase(), resolve('src/server.ts').toLowerCase());
  assert.equal(parsed.argv[1], '--open');
});

test('importBackup prevents sealed erasure, sample downgrade, verdict rollback/replacement, and release rollback', () => {
  const tmpRoot = mkdtempSync(resolve('tests', 'reg-'));
  const store = new RemainderStore(join(tmpRoot, 'data'), () => new Date('2026-12-25T12:00:00Z'));
  try {
    store.deleteSamples();
    const emptySnapshot = store.exportBackup();

    store.createItem({
      category: 'opus',
      title: '不可回滚的主权承诺',
      originDate: '2020-01-01',
      originQuote: '当年立下的字据',
    });
    const id = store.getState().items[0].id;
    store.slot(id, {
      acknowledgedRuleIds: [],
      firstStepAction: '今晚21点前完成最小验证脚本并保存输出',
      killList: '关停分散精力的支线任务',
      fearTruth: '害怕结果不如预期',
      falsifiableMilestone: '2027-01-08前跑通全链路实测',
      reviewDueDate: '2027-01-08',
      sealNow: true,
    });
    const preVerdictSnapshot = store.exportBackup();

    store.verdict(id, {
      outcome: 'honest_miss',
      reflection: '第一次检验未通过，记录真实原因',
    });
    const postVerdictSnapshot = store.exportBackup();

    // 1. Pre-creation empty backup rejected and state unchanged
    assert.throws(() => store.importBackup(emptySnapshot), { statusCode: 409, code: 'SEAL_IMMUTABLE' });
    assert.equal(store.getState().items[0].verdicts.length, 1);

    // 2. Snapshot prior to verdict rejected
    assert.throws(() => store.importBackup(preVerdictSnapshot), { statusCode: 409, code: 'SEAL_IMMUTABLE' });

    // 3. Reclassifying sealed commitment as isSample:true rejected
    const sampleForged = structuredClone(postVerdictSnapshot);
    sampleForged.items[0].isSample = true;
    assert.throws(() => store.importBackup(rehashBundle(sampleForged)), {
      statusCode: 409,
      code: 'SEAL_IMMUTABLE',
    });

    // 4. Sealed release cannot be rolled back to slotted by pre-release snapshot
    store.release(id, { releaseNote: '已完成历史使命，正式放下' });
    assert.throws(() => store.importBackup(postVerdictSnapshot), {
      statusCode: 409,
      code: 'SEAL_IMMUTABLE',
    });
    assert.equal(store.getState().items[0].status, 'released');
  } finally {
    store.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('spark blocks released items, rejects presentDate before originDate or null, and locks initial presentDate across days', () => {
  const tmpRoot = mkdtempSync(resolve('tests', 'dates-'));
  let currentDay = new Date('2026-12-25T12:00:00Z');
  const store = new RemainderStore(join(tmpRoot, 'data'), () => currentDay);
  try {
    store.deleteSamples();
    store.createItem({
      category: 'self',
      title: '测试时间先后与跨天固定',
      originDate: '2024-05-10',
      originQuote: '五月十日的记录',
    });
    const id = store.getState().items[0].id;

    // Reverse date (presentDate < originDate) rejected
    assert.throws(
      () =>
        store.spark(id, {
          firstStepAction: '今晚20点整理出第一份清单并发送确认',
          presentDate: '2024-05-01',
        }),
      { statusCode: 422, code: 'INVALID_DATE' }
    );

    // First spark without explicit presentDate locks today ('2026-12-25')
    store.spark(id, {
      firstStepAction: '今晚20点整理出第一份清单并发送确认',
    });
    assert.equal(store.getState().items[0].presentDate, '2026-12-25');

    // Clearing presentDate to null is rejected
    assert.throws(
      () =>
        store.spark(id, {
          firstStepAction: '今晚20点整理出第一份清单并发送确认',
          presentDate: null,
        }),
      { statusCode: 422, code: 'INVALID_DATE' }
    );

    // Advancing clock to next day keeps presentDate locked at '2026-12-25'
    currentDay = new Date('2026-12-26T12:00:00Z');
    assert.equal(store.getState().items[0].presentDate, '2026-12-25');

    // Once released, spark is rejected with 409 RELEASED
    store.release(id, { releaseNote: '正式释怀归档' });
    assert.throws(
      () =>
        store.spark(id, {
          firstStepAction: '今晚20点重新尝试修改已释怀条目',
        }),
      { statusCode: 409, code: 'RELEASED' }
    );
  } finally {
    store.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('server strictly enforces application/json even when Origin and Sec-Fetch-Site are both absent', async (t) => {
  const tmpRoot = mkdtempSync(resolve('tests', 'csrf-'));
  const server = createRemainderServer({
    dataDir: join(tmpRoot, 'data'),
    publicDir: resolve('public'),
    clock: () => new Date('2026-12-25T12:00:00Z'),
  });
  const port = await listenRemainderServer(server, 0);
  t.after(async () => {
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  const crossSiteRes = await fetch(`${base}/api/samples`, {
    method: 'DELETE',
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(crossSiteRes.status, 403);

  // Missing BOTH Origin and Sec-Fetch-Site with text/plain valid JSON must be rejected with 415
  const noHeadersTextPlainRes = await fetch(`${base}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({
      category: 'self',
      title: '无头表单伪造请求',
      originDate: '2020-01-01',
      originQuote: '不应写入账本',
    }),
  });
  assert.equal(noHeadersTextPlainRes.status, 415);
});

test('maximum allowed media library (12 x 8 MiB = 96 MiB) exports and restores over HTTP within backup limit', async (t) => {
  assert.equal(MAX_TOTAL_MEDIA_BYTES, 96 * 1024 * 1024);
  const srcRoot = mkdtempSync(resolve('tests', 'maxsrc-'));
  const dstRoot = mkdtempSync(resolve('tests', 'maxdst-'));
  const srcServer = createRemainderServer({
    dataDir: join(srcRoot, 'data'),
    publicDir: resolve('public'),
    clock: () => new Date('2026-12-25T12:00:00Z'),
  });
  const dstServer = createRemainderServer({
    dataDir: join(dstRoot, 'data'),
    publicDir: resolve('public'),
    clock: () => new Date('2026-12-25T12:00:00Z'),
  });
  const srcPort = await listenRemainderServer(srcServer, 0);
  const dstPort = await listenRemainderServer(dstServer, 0);
  t.after(async () => {
    await new Promise<void>((done) => srcServer.close(() => done()));
    await new Promise<void>((done) => dstServer.close(() => done()));
    rmSync(srcRoot, { recursive: true, force: true });
    rmSync(dstRoot, { recursive: true, force: true });
  });

  const srcBase = `http://127.0.0.1:${srcPort}`;
  const dstBase = `http://127.0.0.1:${dstPort}`;

  await fetch(`${srcBase}/api/samples`, { method: 'DELETE' });
  await fetch(`${dstBase}/api/samples`, { method: 'DELETE' });

  const eightMiB = 8 * 1024 * 1024;
  for (let i = 0; i < 12; i++) {
    const buf = Buffer.alloc(eightMiB, i + 1);
    const dataUrl = 'data:image/png;base64,' + buf.toString('base64');
    const res = await fetch(`${srcBase}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'self',
        title: `大图档案 #${i + 1}`,
        originDate: '2020-01-01',
        originQuote: '测试完整备份上限往返',
        originMediaDataUrl: dataUrl,
      }),
    });
    assert.equal(res.status, 200);
  }

  // 13th distinct image exceeding 96 MiB total quota is rejected with 413
  const overflowBuf = Buffer.alloc(1024, 99);
  const overflowRes = await fetch(`${srcBase}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'self',
      title: '超额图片',
      originDate: '2020-01-01',
      originQuote: '应被配额守卫拦截',
      originMediaDataUrl: 'data:image/png;base64,' + overflowBuf.toString('base64'),
    }),
  });
  assert.equal(overflowRes.status, 413);

  // Export full ~128+ MiB JSON bundle and restore over HTTP into destination server
  const backupText = await (await fetch(`${srcBase}/api/export/backup.json`)).text();
  assert.ok(Buffer.byteLength(backupText) > 128 * 1024 * 1024);

  const importRes = await fetch(`${dstBase}/api/import/backup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: backupText,
  });
  assert.equal(importRes.status, 200);
  const restoredState = await importRes.json();
  assert.equal(restoredState.items.length, 12);
});
