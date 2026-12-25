import type { LedgerStateResponse } from './types.ts';
import { canonicalJson, sealPayload, sha256, verdictPayload } from './engine.ts';

function fingerprints(items: LedgerStateResponse['items']) {
  return items.filter(i => i.sealHash !== null).map(i => ({
    id: i.id, seal: i.sealHash, length: i.verdicts.length, head: i.verdicts.at(-1)?.entryHash ?? null,
  }));
}

export function buildPortableCapsuleHtml(state: LedgerStateResponse, inlineMedia: (filename: string) => string): string {
  const payload = JSON.stringify(state, (key, value) => {
    if ((key === 'originMediaUrl' || key === 'presentMediaUrl') && value !== null) {
      return inlineMedia(value.slice('/api/media/'.length));
    }
    return value;
  }).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>余生账本 · 离线时间胶囊</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1080px;padding:5vw;color:#302d25;background:#f6f2e8;font:17px/1.75 Georgia,'Songti SC',serif}
header,article,footer{padding:2em 0;border-top:1px solid #aaa28d}h1,h2,p{margin:0 0 .6em}h1{font-size:clamp(2em,6vw,4.6em);line-height:1.2}
small,output,code{font:14px/1.6 monospace;color:#77583e}small{letter-spacing:.1em}p,code,h2{white-space:pre-wrap;overflow-wrap:anywhere}
nav,#slots{display:flex;flex-wrap:wrap;gap:8px;margin:1.3em 0}button{font:inherit;padding:.35em .8em;background:none;color:inherit;border:1px solid #94866d;cursor:pointer}
button[aria-pressed=true],button:hover,.taken{background:#304d43;color:#fff}#slots span{width:3.1em;height:4.5em;border:1px solid #94866d;padding:.35em;font-size:14px;text-align:center}
figure{margin:1em 0;max-width:760px}.pair{position:relative;aspect-ratio:8/5;background:#e1dbce}.pair img{position:absolute;width:100%;height:100%;object-fit:contain;background:#e1dbce}
input{width:100%;accent-color:#304d43}output{display:block;margin-top:1em}b{color:#77583e}blockquote{border-left:2px solid #94866d;margin:1em 0;padding-left:1em;white-space:pre-wrap;overflow-wrap:anywhere}
</style></head><body>
<header><small id="date"></small><h1>余生账本</h1><p id="quota"></p><div id="slots"></div>
<button id="verify">校验全部 SHA-256 封印指纹</button><output id="result" aria-live="polite">可离线核对承诺和裁决链。请另存可信的原始指纹以核对来源。</output></header>
<nav aria-label="筛选记录"></nav><main></main><footer><h2>防自欺规则</h2></footer>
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
function add(parent,tag,text){
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  parent.append(node);
  return node;
}
$('#date').textContent='REMAINDER  /  离线存档  /  '+state.serverToday;
$('#quota').textContent='未来 '+state.profile.horizonYears+' 年，每日自主时间 '+q.sovereignHoursPerDay.toFixed(2)+' 小时，共 '+q.totalSovereignBlocks+' 个时间块。已占 '+q.occupiedSlots+' 席，余 '+q.freeSlots+' 席。';
const occupied=new Map(items.filter(i=>i.status==='slotted').map(i=>[i.slotIndex,i]));
function slot(n){
  const block=add($('#slots'),'span',String(n).padStart(2,'0'));
  if(occupied.has(n)){block.className='taken';block.title=occupied.get(n).title}
}
for(let n=1;n<=Math.min(q.totalOpusSlots,500);n++)slot(n);
if(q.totalOpusSlots>500){
  add($('#slots'),'small','… 另列出 500 号以后的已占席位');
  for(const n of occupied.keys())if(n>500)slot(n);
}
const labels={all:'全部',slotted:'铸入席位',sparked:'跨时空显影',drifting:'悬置改天',released:'已释怀'};
const outcomes={fulfilled:'兑现',pivoted:'转向',honest_miss:'未达成'};
function diptych(parent,i){
  if(!i.originMediaUrl&&!i.presentMediaUrl)return;
  const fig=add(parent,'figure'),pair=add(fig,'div');pair.className='pair';
  function photo(url,alt){const img=add(pair,'img');img.alt=alt;img.src=url;return img}
  if(i.originMediaUrl)photo(i.originMediaUrl,'当年');
  if(i.presentMediaUrl){
    const after=photo(i.presentMediaUrl,'此刻');
    if(i.originMediaUrl){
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
    for(const [label,value] of [['第一步',i.firstStepAction],['现实记录 '+(i.presentDate||''),i.presentNote],['放弃',i.killList],['恐惧',i.fearTruth],['证伪标准',i.falsifiableMilestone],['复盘日',i.reviewDueDate],['释怀',i.releaseNote]]){
      if(value){const p=add(a,'p');add(p,'b',label+'　');p.append(value)}
    }
    if(i.sealHash)add(a,'code','SHA-256 '+i.sealHash);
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
