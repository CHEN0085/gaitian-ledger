import type { LedgerStateResponse } from './types.ts';
import { canonicalJson, sealPayload, sha256, verdictPayload } from './engine.ts';
import { emotionLabels, outcomeLabels, statusLabels } from './labels.ts';

function fingerprints(items: LedgerStateResponse['items']) {
  return items.filter(i => i.sealHash !== null).map(i => ({
    id: i.id, seal: i.sealHash, length: i.verdicts.length, head: i.verdicts.at(-1)?.entryHash ?? null,
  }));
}

export function buildPortableCapsuleHtml(state: LedgerStateResponse, inlineMedia: (filename: string) => string): string {
  const mediaAssets: Record<string, string> = {};
  const mappedState = {
    ...state,
    items: state.items.map(item => {
      const toRef = (url: string | null): string | null => {
        if (!url) return null;
        if (!url.startsWith('/api/media/')) return url;
        const filename = url.slice('/api/media/'.length);
        if (!Object.hasOwn(mediaAssets, filename)) {
          mediaAssets[filename] = inlineMedia(filename);
        }
        return 'asset:' + filename;
      };
      return {
        ...item,
        originMediaUrl: toRef(item.originMediaUrl),
        presentMediaUrl: toRef(item.presentMediaUrl),
        milestones: item.milestones.map(m => ({ ...m, mediaUrl: toRef(m.mediaUrl) })),
      };
    }),
    mediaAssets,
  };
  const payload = JSON.stringify(mappedState).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>剩下的额度 · 离线网页存档</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#0F1828;background:#EEF1F5;font:16px/1.8 system-ui,sans-serif;overflow-wrap:anywhere}
nav,main,footer{width:min(92%,960px);margin:1.6rem auto}header{padding:clamp(24px,5vw,60px) max(4%,(100% - 960px)/2);background:#0F1828;color:#F9FAFC;border-bottom:3px solid #A67C2E}
article,footer{padding:clamp(18px,4vw,42px);background:#F9FAFC;border:1px solid #d5dce6;margin-bottom:1.5rem}
h1,h2,h3{font-family:Georgia,'Songti SC',serif;line-height:1.4}h1,h2,p{margin:0 0 .6em}h1{font-size:clamp(1.7rem,4vw,3.1rem)}
small,output,code{font:14px/1.65 monospace;color:#526177}small{letter-spacing:.06em}p,h2,h3,blockquote{white-space:pre-wrap}
header small,header output{color:#D4A953}nav,#slots{display:flex;flex-wrap:wrap;gap:8px}#slots{margin:1.3em 0}
button{font:inherit;padding:.35em .8em;background:transparent;color:inherit;border:1px solid #A67C2E;cursor:pointer}
button[aria-pressed=true],nav button:hover{background:#0F1828;color:#F9FAFC}#verify:hover,.taken{background:#D4A953;color:#0F1828}
#slots span{min-width:2.6em;border:1px solid #A67C2E;padding:.35em;font:14px/1.8 monospace;text-align:center}
figure{margin:1em 0;max-width:760px}.pair{position:relative;aspect-ratio:8/5}.pair img{position:absolute;width:100%;height:100%;object-fit:contain;background:#EEF1F5}
.progress{display:block;max-width:100%;max-height:440px;margin:.7em 0 1.5em}input{width:100%;accent-color:#A67C2E}
output,code{display:block;margin-top:1em}code{color:#B4322A}b{color:#495871}blockquote{border-left:2px solid #A67C2E;margin:1em 0;padding-left:1em}
</style></head><body>
<header><small id="date"></small><h1>剩下的额度 · 离线网页存档</h1><p id="quota"></p><div id="slots"></div>
<button id="verify">校验全部 SHA-256 封印指纹</button><output id="result" aria-live="polite">可离线校验所有已锁定字据的核心承诺字段与裁决链（阶段进展时间轴为可追加笔记，不纳入原字据指纹）。</output></header>
<nav aria-label="筛选记录"></nav><main></main><footer><h2>我的拖延自查表</h2></footer>
<script type="application/json" id="ledger">${payload}</script>
<script>
'use strict';
${canonicalJson.toString()}
${sealPayload.toString()}
${verdictPayload.toString()}
${fingerprints.toString()}
const expectedFingerprints='${sha256(canonicalJson(fingerprints(state.items)))}';
const $ = selector => document.querySelector(selector);
const state = JSON.parse($('#ledger').textContent);
const {items,rules,computation:q} = state;
const mediaAssets = state.mediaAssets || {};
function resolveMedia(url){
  return url && typeof url === 'string' && url.startsWith('asset:') ? (mediaAssets[url.slice(6)] || null) : url;
}
function add(parent,tag,text){
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  parent.append(node);
  return node;
}
$('#date').textContent='存档日期  /  '+state.serverToday;
$('#quota').textContent='未来 '+state.profile.horizonYears+' 年，每天可自主安排 '+q.sovereignHoursPerDay.toFixed(2)+' 小时，共 '+q.totalSovereignBlocks+' 个时间块。大事名额已占 '+q.occupiedSlots+' 个，剩余 '+q.freeSlots+' 个。';
const occupied=new Map(items.filter(i=>i.status==='slotted').map(i=>[i.slotIndex,i]));
function slot(n){
  const block=add($('#slots'),'span',String(n).padStart(2,'0'));
  if(occupied.has(n)){block.className='taken';block.title=occupied.get(n).title}
}
for(let n=1;n<=Math.min(q.totalOpusSlots,500);n++)slot(n);
if(q.totalOpusSlots>500){
  add($('#slots'),'small','… 另列出 500 号以后的已占名额');
  for(const n of occupied.keys())if(n>500)slot(n);
}
const labels=${JSON.stringify({ all: '全部', ...statusLabels })};
const outcomes=${JSON.stringify(outcomeLabels)};
const emotions=${JSON.stringify(emotionLabels)};
function diptych(parent,i){
  const origSrc=resolveMedia(i.originMediaUrl), presSrc=resolveMedia(i.presentMediaUrl);
  if(!origSrc&&!presSrc)return;
  const fig=add(parent,'figure'),pair=add(fig,'div');pair.className='pair';
  function photo(url,alt){const img=add(pair,'img');img.alt=alt;img.src=url;return img}
  if(origSrc)photo(origSrc,'当年');
  if(presSrc){
    const after=photo(presSrc,'此刻');
    if(origSrc){
      const slider=add(fig,'input');slider.type='range';slider.value='50';
      slider.setAttribute('aria-label','拖动比较当年和此刻');
      slider.oninput=()=>after.style.clipPath='inset(0 0 0 '+slider.value+'%)';slider.oninput();
      add(fig,'small','当年  ←  拖动比较  →  此刻');
    }
  }
}
function render(filter){
  const main=$('main');main.replaceChildren();
  for(const button of document.querySelectorAll('nav button'))button.setAttribute('aria-pressed',String(button.dataset.filter===filter));
  for(const i of items){
    if(filter!=='all'&&i.status!==filter)continue;
    const a=add(main,'article');
    add(a,'small',(i.isSample?'示例 · ':'')+labels[i.status]+(i.slotIndex?' #'+i.slotIndex:'')+'  /  '+i.originDate+'  /  '+(i.isApproximateElapsed?'约 ':'')+i.elapsedDays+' 天');
    add(a,'h2',i.title);add(a,'blockquote',i.originQuote);diptych(a,i);
    for(const [label,value] of [['拖延原因',emotions[i.emotionTag]],['第一步行动',i.firstStepAction],
      ['现在记录',[i.presentDate,i.presentNote].filter(Boolean).join(' · ')],['为了做它放弃',i.killList],
      ['心里害怕的事',i.fearTruth],['验收标准',i.falsifiableMilestone],['止损触发线',i.killCriteria],
      ['立据把握度',i.confidencePercent==null?null:i.confidencePercent+'%'],['验收日',i.reviewDueDate],['放下理由',i.releaseNote]]){
      if(value){const p=add(a,'p');add(p,'b',label+'　');p.append(value)}
    }
    if(i.sealHash)add(a,'code','SHA-256 '+i.sealHash);
    if(i.milestones.length)add(a,'h3','阶段进展时间轴');
    for(const m of [...i.milestones].sort((x,y)=>x.date.localeCompare(y.date))){
      const p=add(a,'p');add(p,'b',m.date+'　');p.append(m.note);
      const mSrc=resolveMedia(m.mediaUrl);
      if(mSrc){const img=add(a,'img');img.className='progress';img.alt=m.date+' 阶段进展';img.src=mSrc}
    }
    if(i.verdicts.length)add(a,'h3','裁决记录');
    for(const v of i.verdicts){add(a,'p',v.createdAt.slice(0,10)+' · '+outcomes[v.outcome]+'　'+v.reflection);add(a,'code',v.entryHash)}
  }
  if(!main.childElementCount)add(main,'p','此处还没有记录。');
}
for(const [filter,label] of Object.entries(labels)){
  const button=add($('nav'),'button',label);button.dataset.filter=filter;button.onclick=()=>render(filter);
}
render('all');
for(const r of rules){add($('footer'),'h3',(r.isSample?'示例 · ':'')+r.excusePattern);add($('footer'),'p',r.redFlagSignal);add($('footer'),'p',r.hardInterceptor)}
async function digest(data){
  const bytes=new TextEncoder().encode(canonicalJson(data));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
$('#verify').onclick=async()=>{
  const out=$('#result');out.textContent='正在校验…';
  let seals=0,entries=0;
  try{
    if(!globalThis.crypto?.subtle){out.textContent='当前浏览器不支持本地 SHA-256 校验。';return}
    const failures=[];
    if(await digest(fingerprints(items))!==expectedFingerprints)failures.push('封印清单或裁决链尾与导出时不一致');
    for(const i of items){
      if(i.sealHash===null&&i.sealedAt===null&&!i.verdicts.length)continue;
      let valid=!!i.sealedAt&&i.sealHash===await digest(sealPayload(i));
      let prev=i.sealHash;seals++;
      for(const v of i.verdicts){
        const hash=await digest(verdictPayload(v));
        if(v.itemId!==i.id||v.prevHash!==prev||v.entryHash!==hash)valid=false;
        prev=v.entryHash;entries++;
      }
      if(!valid)failures.push(i.title);
    }
    out.textContent=failures.length?'校验失败：'+failures.join('、'):'校验通过：'+seals+' 道封印，'+entries+' 条裁决。';
  }catch{out.textContent='校验失败，请检查存档完整性。'}
};
</script></body></html>`;
}
