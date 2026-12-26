import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LedgerStateResponse, MarkdownExportResult, RemainderItem } from './types.ts';
import { emotionLabels, outcomeLabels, statusLabels } from './labels.ts';

const categories = { kinship: '家人与亲情', opus: '想做成的作品/大事', self: '个人心愿与爱好', bond: '朋友与远方' };

function text(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/[\\*_\[\]~\x60]/g, '\\$&').replace(/\r\n?|\n/g, '  \n  ');
}

function overview({ profile, computation: q, serverToday, items }: LedgerStateResponse, links?: string[]) {
  const lines = ['# 剩下的额度 · 总览与未来大事名额', '',
    serverToday + ' · 未来 ' + profile.horizonYears + ' 年，每天可自主安排 ' + q.sovereignHoursPerDay.toFixed(2)
      + ' 小时，共 ' + q.totalSovereignBlocks + ' 个时间块。',
    '', '未来大事共 ' + q.totalOpusSlots + ' 个名额，已占 ' + q.occupiedSlots + ' 个，剩余 ' + q.freeSlots + ' 个。', '',
    '## 全部记录（' + items.length + '）', ''];
  items.forEach((item, k) => {
    const label = text(item.title.replace(/[\r\n]+/g, ' '));
    const title = links ? '[' + label + '](' + links[k] + ')' : label;
    lines.push('- ' + (item.slotIndex ? '第 ' + item.slotIndex + ' 号 · ' : '') + statusLabels[item.status]
      + ' · ' + title + (item.isSample ? '（示例）' : ''));
  });
  return lines.join('\n') + '\n';
}

function rulesMarkdown({ rules }: LedgerStateResponse) {
  const lines = ['# 我的拖延自查表'];
  if (!rules.length) lines.push('', '还没有自查规则。');
  for (const r of rules) {
    lines.push('', '## ' + (r.isSample ? '示例 · ' : '') + text(r.excusePattern), '',
      '- 危险信号：' + text(r.redFlagSignal), '- 立即行动：' + text(r.hardInterceptor));
  }
  return lines.join('\n') + '\n';
}

function itemMarkdown(i: RemainderItem, folder: boolean) {
  const lines: string[] = [];
  if (folder) {
    const { id, title, status, category, originDate, presentDate, slotIndex, confidencePercent, sealHash } = i;
    const meta = { id, title, status, category, originDate, presentDate, slotIndex, confidencePercent, sealHash };
    lines.push('---', ...Object.entries(meta).map(([k, v]) => k + ': ' + JSON.stringify(v)), '---', '');
  }
  function photo(label: string, url: string | null) {
    if (folder && url) lines.push('', '![' + label + '](assets/' + url.split('/').at(-1) + ')', '');
  }
  lines.push('# ' + text(i.title), '', (i.isSample ? '示例 · ' : '') + categories[i.category] + ' · ' + statusLabels[i.status]
    + (i.slotIndex ? ' · 第 ' + i.slotIndex + ' 号' : ''), '',
    i.originDate + ' 起，已过' + (i.isApproximateElapsed ? '约' : '') + ' ' + i.elapsedDays + ' 天。', '',
    '> ' + text(i.originQuote).replaceAll('\n', '\n> '), '');
  photo('当年', i.originMediaUrl);
  const fields = [
    ['拖延原因', i.emotionTag && emotionLabels[i.emotionTag]], ['第一步行动', i.firstStepAction],
    ['迈出第一步的日期', i.presentDate], ['现在记录', i.presentNote], ['为了做它放弃', i.killList],
    ['心里害怕的事', i.fearTruth], ['验收标准', i.falsifiableMilestone], ['验收日', i.reviewDueDate],
    ['立据把握度', i.confidencePercent == null ? null : i.confidencePercent + '%'], ['止损触发线', i.killCriteria],
    ['放下理由', i.releaseNote], ['放下时间', i.releasedAt], ['封印时间', i.sealedAt], ['SHA-256', i.sealHash],
  ];
  for (const [label, value] of fields) if (value) lines.push('- ' + label + '：' + text(value));
  photo('现在', i.presentMediaUrl);
  if (i.milestones.length) lines.push('', '## 阶段进展时间轴', '');
  for (const m of i.milestones.toSorted((a, b) => a.date.localeCompare(b.date))) {
    lines.push('- ' + m.date + ' · ' + text(m.note));
    photo('阶段进展 ' + m.date, m.mediaUrl);
  }
  if (i.verdicts.length) lines.push('', '## 裁决链', '');
  for (const v of i.verdicts) {
    lines.push('- ' + v.createdAt + ' · ' + outcomeLabels[v.outcome] + ' · ' + text(v.reflection),
      '  - 上一条指纹：' + v.prevHash, '  - SHA-256：' + v.entryHash);
  }
  return lines.join('\n') + '\n';
}

function dailyMarkdown(state: LedgerStateResponse, folder: boolean) {
  const notes = state.notes || [];
  const tasks = state.dailyTasks || [];
  if (!notes.length && !tasks.length) return '';
  const lines = ['# 日常闪念与每日待办'];
  if (notes.length) {
    lines.push('', '## 日常闪念与回声（' + notes.length + '）', '');
    for (const n of notes.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      const tags = n.tags.length ? ' [' + n.tags.map(t => '#' + t).join(' ') + ']' : '';
      lines.push('- **' + n.date + '**' + (n.pinned ? ' 📌' : '') + tags + ' · ' + text(n.content || '（配图闪念）'));
      if (folder && n.mediaUrl) lines.push('', '![闪念配图](assets/' + n.mediaUrl.split('/').at(-1) + ')', '');
    }
  }
  if (tasks.length) {
    lines.push('', '## 每日待办与完成记录（' + tasks.length + '）', '');
    for (const t of tasks) {
      const mark = t.completedAt ? '[x]' : '[ ]';
      const meta = [t.completedDate || t.scheduledDate || '收件箱', t.focusMinutes > 0 ? '专注 ' + t.focusMinutes + ' 分钟' : ''].filter(Boolean).join(' · ');
      lines.push('- ' + mark + ' ' + text(t.title) + '（' + meta + '）');
    }
  }
  return lines.join('\n') + '\n';
}

export function singleMarkdown(state: LedgerStateResponse) {
  const daily = dailyMarkdown(state, false);
  const parts = [overview(state), ...state.items.map(i => itemMarkdown(i, false)), rulesMarkdown(state)];
  if (daily) parts.push(daily);
  return parts.join('\n---\n\n');
}

function itemFilename(item: RemainderItem, index: number) {
  const slug = [...item.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')].slice(0, 48).join('');
  // Reserve 99 for the checklist even in large ledgers.
  return String(index < 98 ? index + 1 : index + 2).padStart(2, '0') + '-' + (slug || '记录') + '.md';
}

export function writeMarkdownFolder(base: string, now: Date, state: LedgerStateResponse, media: Set<string>,
  read: (filename: string) => Buffer): MarkdownExportResult {
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, '0')).join('');
  const stem = join(base, 'remainder-markdown-' + state.serverToday.replaceAll('-', '') + '-' + time);
  mkdirSync(base, { recursive: true });
  let exportDir = stem;
  try {
    mkdirSync(exportDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    exportDir += '-' + randomUUID().slice(0, 8);
    mkdirSync(exportDir);
  }
  const files: string[] = [];
  function write(name: string, data: string | Buffer) {
    writeFileSync(join(exportDir, name), data, { flag: 'wx' });
    files.push(name);
  }
  try {
    const links = state.items.map(itemFilename);
    write('00-总览与未来大事名额.md', overview(state, links));
    state.items.forEach((item, k) => write(links[k], itemMarkdown(item, true)));
    write('99-我的拖延自查表.md', rulesMarkdown(state));
    const dailyMd = dailyMarkdown(state, true);
    if (dailyMd) write('98-日常闪念与每日待办.md', dailyMd);
    mkdirSync(join(exportDir, 'assets'));
    for (const filename of media) write('assets/' + filename, read(filename));
    return { exportDir, fileCount: files.length, files };
  } catch (error) {
    rmSync(exportDir, { recursive: true, force: true });
    throw error;
  }
}
