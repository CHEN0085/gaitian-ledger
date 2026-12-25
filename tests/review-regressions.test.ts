import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { RemainderStore } from '../src/db.ts';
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

test('Windows launcher .cmd uses strict CRLF and resolves repo server from SystemRoot without stderr', () => {
  const cmdName = readdirSync('.').find((f) => f.endsWith('.cmd'));
  assert.ok(cmdName, 'Expected launcher .cmd in repository root');
  const cmdPath = resolve(cmdName);
  const raw = readFileSync(cmdPath);

  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === 0x0a) {
      assert.equal(raw[i - 1], 0x0d, `Found bare LF without CR at byte offset ${i} in ${cmdName}`);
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

test('importBackup prevents sealed commitment erasure, sample reclassification, and verdict rollback', () => {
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
    const fullSnapshot = store.exportBackup();

    // 1. Pre-creation empty backup cannot wipe an existing sealed commitment
    assert.throws(() => store.importBackup(emptySnapshot), { statusCode: 409, code: 'SEAL_IMMUTABLE' });

    // 2. Snapshot prior to verdict cannot roll back recorded verdicts
    assert.throws(() => store.importBackup(preVerdictSnapshot), { statusCode: 409, code: 'SEAL_IMMUTABLE' });

    // 3. Reclassifying sealed commitment as isSample:true is blocked
    const sampleForged = structuredClone(fullSnapshot);
    sampleForged.items[0].isSample = true;
    assert.throws(() => store.importBackup(rehashBundle(sampleForged)), {
      statusCode: 409,
      code: 'SEAL_IMMUTABLE',
    });

    // 4. Valid superset/identical backup succeeds cleanly
    store.importBackup(fullSnapshot);
    assert.equal(store.getState().items[0].verdicts.length, 1);
  } finally {
    store.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('server blocks cross-site Sec-Fetch-Site and non-JSON form CSRF even without Origin header', async (t) => {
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

  const formUrlEncodedRes = await fetch(`${base}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'title=csrf',
  });
  assert.equal(formUrlEncodedRes.status, 415);

  const browserTextPlainRes = await fetch(`${base}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'Sec-Fetch-Site': 'same-origin' },
    body: '{"category":"self","title":"csrf","originDate":"2020","originQuote":"quote"}',
  });
  assert.equal(browserTextPlainRes.status, 415);
});
