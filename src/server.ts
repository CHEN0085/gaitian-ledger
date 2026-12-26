import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import type { IncomingMessage, ServerResponse, Server } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPortableCapsuleHtml } from './capsule.ts';
import { RemainderStore } from './db.ts';
import { buildWakeupIcs, LedgerError } from './engine.ts';
import type {
  BackupBundle, CreateAndSlotInput, CreateDailyTaskInput, CreateFlashNoteInput, CreateItemInput,
  CreateMilestoneInput, CreateRuleInput, CreateVerdictInput, QuotaProfile, ReleaseItemInput,
  RolloverTasksInput, SlotItemInput, SparkItemInput, UpdateDailyTaskInput, UpdateDraftInput, UpdateFlashNoteInput,
} from './types.ts';

interface ServerOptions {
  dataDir: string;
  publicDir: string;
  clock?: () => Date;
}

const host = '127.0.0.1';
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function send(res: ServerResponse, body: string | Buffer, mime: string, filename?: string) {
  res.setHeader('Content-Type', mime);
  if (filename) res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
  res.end(body);
}

function json(res: ServerResponse, data: unknown, filename?: string) {
  send(res, JSON.stringify(data), 'application/json; charset=utf-8', filename);
}

function notFound(): never {
  throw new LedgerError(404, 'NOT_FOUND', '未找到请求的资源。');
}

async function readBody(req: IncomingMessage, limit: number): Promise<object> {
  const chunks: Buffer[] = [];
  let size = 0;
  const mimeType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  function requireJsonMime() {
    if (mimeType !== 'application/json') {
      req.resume();
      throw new LedgerError(415, 'UNSUPPORTED_MEDIA_TYPE', '仅接受 application/json 请求。');
    }
  }
  function tooLarge(): never {
    req.resume();
    throw new LedgerError(413, 'PAYLOAD_TOO_LARGE', '请求体过大，请减小图片或备份大小。');
  }
  const declaredLength = Number(req.headers['content-length']);
  if (declaredLength > 0) requireJsonMime();
  if (declaredLength > limit) tooLarge();
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 0) requireJsonMime();
    if (size > limit) tooLarge();
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* All malformed JSON receives the same public error. */ }
  throw new LedgerError(400, 'INVALID_JSON', '请提交有效的 JSON 对象。');
}

function staticFile(res: ServerResponse, root: string, path: string) {
  if (!existsSync(root)) notFound();
  const base = realpathSync(root);
  const candidate = resolve(base, path === '/' ? 'index.html' : path.slice(1));
  const mime = types[extname(candidate).toLowerCase()];
  if (!mime || !existsSync(candidate)) notFound();
  const file = realpathSync(candidate);
  const rel = relative(base, file);
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep) || !statSync(file).isFile()) notFound();
  send(res, readFileSync(file), mime);
}

function requestPath(req: IncomingMessage): string {
  const raw = (req.url ?? '').split('?')[0];
  let path: string;
  try { path = decodeURIComponent(raw); } catch { notFound(); }
  if (!path.startsWith('/') || path.includes('//') || /[\\:\0]/.test(path) || path.split('/').includes('..')) notFound();
  return path;
}

async function route(req: IncomingMessage, res: ServerResponse, store: RemainderStore, publicDir: string, dataDir: string) {
  const { origin, host: authority } = req.headers;
  const fetchSite = req.headers['sec-fetch-site'];
  const allowed = [host, 'localhost'].map(name => name + ':' + req.socket.localPort);
  if (!allowed.includes(authority?.toLowerCase() ?? '') ||
      (origin !== undefined && !allowed.some(name => origin === 'http://' + name)) ||
      (typeof fetchSite === 'string' && !['same-origin', 'none'].includes(fetchSite))) {
    throw new LedgerError(403, 'FORBIDDEN_ORIGIN', '只允许本机账本页面访问。');
  }
  const path = requestPath(req);
  const method = req.method;
  if (method === 'GET') {
    if (path === '/book') return staticFile(res, publicDir, '/book.html');
    if (path === '/api/export/ledger.md') {
      return send(res, store.buildSingleMarkdown(), 'text/markdown; charset=utf-8', 'remainder-ledger.md');
    }
    if (path === '/api/state') {
      res.setHeader('X-Ledger-State-Hash', store.getStateHash());
      return json(res, store.getState());
    }
    if (path === '/api/export/backup.json') return json(res, store.exportBackup(), 'remainder-backup.json');
    if (path === '/api/export/capsule.html') {
      const html = buildPortableCapsuleHtml(store.getState(), filename => {
        const { bytes, mimeType } = store.readMedia(filename);
        return 'data:' + mimeType + ';base64,' + bytes.toString('base64');
      });
      return send(res, html, types['.html'], 'remainder-capsule.html');
    }
    if (path.startsWith('/api/media/')) {
      const { bytes, mimeType } = store.readMedia(path.slice('/api/media/'.length));
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      return send(res, bytes, mimeType);
    }
    const wakeup = /^\/api\/items\/([^/]+)\/wakeup\.ics$/.exec(path);
    if (wakeup) {
      const item = store.getState().items.find(i => i.id === wakeup[1]);
      if (!item) notFound();
      return send(res, buildWakeupIcs(item), 'text/calendar; charset=utf-8', 'wakeup.ics');
    }
    if (path.startsWith('/api/')) notFound();
    return staticFile(res, publicDir, path);
  }
  if (!['POST', 'DELETE', 'PUT', 'PATCH'].includes(method ?? '')) notFound();
  const body = await readBody(req, (path === '/api/import/backup' ? 256 : 15) * 1024 * 1024);
  const record = /^\/api\/(items|rules|tasks|notes)\/([^/]+)$/.exec(path);
  const action = /^\/api\/items\/([^/]+)\/(spark|slot|release|seal|verdicts|milestones)$/.exec(path);
  if (method === 'PUT' && path === '/api/profile') store.updateProfile(body as Partial<QuotaProfile>);
  else if (method === 'PATCH' && record?.[1] === 'items') store.updateDraft(record[2], body as UpdateDraftInput);
  else if (method === 'PATCH' && record?.[1] === 'tasks') store.updateTask(record[2], body as UpdateDailyTaskInput);
  else if (method === 'PATCH' && record?.[1] === 'notes') store.updateNote(record[2], body as UpdateFlashNoteInput);
  else if (method === 'POST' && path === '/api/items/create-and-slot') store.createAndSlot(body as CreateAndSlotInput);
  else if (method === 'POST' && path === '/api/export/markdown') return json(res, store.exportMarkdownFolder(join(dataDir, 'exports')));
  else if (method === 'POST' && path === '/api/items') store.createItem(body as CreateItemInput);
  else if (method === 'POST' && path === '/api/tasks') store.createTask(body as CreateDailyTaskInput);
  else if (method === 'POST' && path === '/api/tasks/rollover') store.rolloverTasks(body as RolloverTasksInput);
  else if (method === 'POST' && path === '/api/notes') store.createNote(body as CreateFlashNoteInput);
  else if (method === 'POST' && path === '/api/rules') store.createRule(body as CreateRuleInput);
  else if (method === 'POST' && path === '/api/import/backup') {
    const rawExpected = req.headers['x-expected-state-hash'];
    const expectedHash = typeof rawExpected === 'string' && rawExpected.trim() ? rawExpected.trim() : undefined;
    store.importBackup(body as BackupBundle, expectedHash);
  }
  else if (method === 'DELETE' && path === '/api/samples') store.deleteSamples();
  else if (method === 'DELETE' && record?.[1] === 'tasks') store.deleteTask(record[2]);
  else if (method === 'DELETE' && record?.[1] === 'notes') store.deleteNote(record[2]);
  else if (method === 'DELETE' && record) store.deleteRecord(record[1] as 'items' | 'rules', record[2]);
  else if (method === 'POST' && action) {
    const [, id, verb] = action;
    switch (verb) {
      case 'spark': store.spark(id, body as SparkItemInput); break;
      case 'slot': store.slot(id, body as SlotItemInput); break;
      case 'release': store.release(id, body as ReleaseItemInput); break;
      case 'seal': store.sealItem(id, body); break;
      case 'verdicts': store.verdict(id, body as CreateVerdictInput); break;
      case 'milestones': store.addMilestone(id, body as CreateMilestoneInput); break;
    }
  } else notFound();
  json(res, store.getState());
}

export function createRemainderServer({ dataDir, publicDir, clock }: ServerOptions): Server {
  const store = new RemainderStore(dataDir, clock);
  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    route(req, res, store, publicDir, dataDir).catch(error => {
      const e = error instanceof LedgerError ? error : new LedgerError(500, 'INTERNAL_ERROR', '账本暂时无法完成请求。');
      res.statusCode = e.statusCode;
      json(res, { error: e.code, message: e.message, flaggedPhrases: e.flaggedPhrases });
    });
  });
  server.once('close', () => store.close());
  // Even a caller using listen(0) must never expose the ledger on all interfaces.
  const listen = server.listen.bind(server);
  server.listen = ((...args: unknown[]) => {
    const first = args[0];
    const port = typeof first === 'object' && first !== null ? Reflect.get(first, 'port') : first;
    const callback = args.find(arg => typeof arg === 'function');
    if (typeof port !== 'number') throw new TypeError('请指定数字端口。');
    return listen(port, host, callback as (() => void) | undefined);
  }) as Server['listen'];
  return server;
}

export function listenRemainderServer(server: Server, port = 4321, fallback = true): Promise<number> {
  return new Promise((resolvePort, reject) => {
    function onError(error: NodeJS.ErrnoException) {
      server.off('listening', onListening);
      if (fallback && port !== 0 && error.code === 'EADDRINUSE') {
        resolvePort(listenRemainderServer(server, 0, false));
      } else reject(error);
    }
    function onListening() {
      server.off('error', onError);
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('本机监听失败。'));
      resolvePort(address.port);
    }
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

if (import.meta.main || (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const server = createRemainderServer({ dataDir: join(root, 'data'), publicDir: join(root, 'public') });
  const port = await listenRemainderServer(server, Number(process.env.PORT || 4321));
  const url = 'http://' + host + ':' + port;
  console.log('========================================================');
  console.log('  剩下的额度 · REMAINDER (本地零云端主权账本)');
  console.log('  本机访问地址：' + url);
  console.log('  数据存储目录：' + join(root, 'data'));
  console.log('========================================================');
  if (process.argv.includes('--open')) {
    if (process.platform === 'win32') {
      execFile('cmd.exe', ['/c', 'start', '', url], () => {});
    }
    console.log('正在默认浏览器中打开本机账本地址：' + url);
  }
}
