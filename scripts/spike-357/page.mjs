// Spike #357's fixture page (hosted runners only; never product code). Three text-entry fields and a button whose click
// changes a paragraph's text (at once, or after the delay the reset names: a page updating itself after an action), above a filler of sections that gives the walk a moderate tree (a few hundred nodes). The
// page owns its timeline: every change to a field's or the paragraph's text is logged with Date.now() (the clock the
// engine's spike timestamps read), from `input` events, mutation records and the click handler itself, so the harness
// can tell what the document held at any instant of an observation. Its command channel is #354's visible-document
// binding (./transport.mjs): the window title carries the page's nonce and only the bound document answers.
export const FIELDS = Object.freeze({input: 'Field input', textarea: 'Field textarea', editable: 'Field editable'});
export const SEED = 'Seed text for the probe field';
export const COUNTER_PREFIX = 'Counter ';
const WORDS = ['amber', 'birch', 'cedar', 'delta', 'ember', 'fjord', 'grove', 'harbor', 'island', 'juniper', 'kestrel', 'lagoon'];

export function page() {
  const sections = Array.from({length: 8}, (_, s) => `<section><h4>Section ${s + 1}</h4><ul>${Array.from({length: 12}, (_, i) =>
    `<li><a href="#s${s}i${i}">Item ${s + 1}.${i + 1}</a> carries a short description of entry ${i + 1}</li>`).join('')}</ul></section>`).join('');
  return `<!doctype html><html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>probe357</title>
<style>
body{margin:10px;font:14px sans-serif}
.f{font:16px/22px Helvetica,Arial,sans-serif;caret-color:transparent;outline:none;box-sizing:border-box;width:740px;padding:6px;border:1px solid #444;display:block;margin:6px 0;white-space:pre-wrap;background:#fff;color:#000}
input.f{height:36px;white-space:pre}
textarea.f{height:76px;resize:none}
div.f{height:76px;overflow:hidden}
#out{font:16px/22px monospace;margin:8px 0}
section{columns:2;font-size:12px}
</style></head><body>
<h3>Observation freshness probe</h3>
<input id="input" class="f" aria-label="${FIELDS.input}" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">
<textarea id="textarea" class="f" aria-label="${FIELDS.textarea}" spellcheck="false" autocorrect="off" autocapitalize="off"></textarea>
<div id="editable" class="f" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${FIELDS.editable}" spellcheck="false" autocorrect="off" autocapitalize="off"></div>
<button id="btn">Change text</button>
<p id="out">${COUNTER_PREFIX}0: start</p>
${sections}
<script>
const identity={pageId:crypto.randomUUID().replaceAll('-',''),timeOrigin:performance.timeOrigin};document.title='probe357:'+identity.pageId;
const WORDS=${JSON.stringify(WORDS)},el={input:document.getElementById('input'),textarea:document.getElementById('textarea'),editable:document.getElementById('editable'),out:document.getElementById('out')};
const read=k=>k==='input'||k==='textarea'?el[k].value:el[k].textContent;
const log=[];let counter=0,latestEpoch=0,clickDelay=0;
const last={};
function note(k,why){const v=read(k);if(last[k]===v)return;last[k]=v;log.push({at:Date.now(),k,v,why})}
for(const k of ['input','textarea','editable'])el[k].addEventListener('input',()=>note(k,'input'));
new MutationObserver(()=>note('editable','mutation')).observe(el.editable,{characterData:true,childList:true,subtree:true});
new MutationObserver(()=>note('out','mutation')).observe(el.out,{characterData:true,childList:true,subtree:true});
const change=()=>{counter++;el.out.textContent='${COUNTER_PREFIX}'+counter+': '+WORDS[counter%WORDS.length];note('out','click')};
document.getElementById('btn').addEventListener('click',()=>{if(clickDelay>0)setTimeout(change,clickDelay);else change()});
for(const k of ['input','textarea','editable','out'])note(k,'load');
function caretEnd(k){const e=el[k];e.focus();if('setSelectionRange'in e){e.setSelectionRange(e.value.length,e.value.length);return}const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)}
const focusedKey=()=>Object.keys(el).find(k=>document.activeElement===el[k])??(document.activeElement?.id||null);
const state=since=>({values:{input:read('input'),textarea:read('textarea'),editable:read('editable'),out:read('out')},focused:focusedKey(),documentHasFocus:document.hasFocus(),visibility:document.visibilityState,logLength:log.length,log:log.slice(since??log.length),at:Date.now()});
const send=o=>fetch('/answer',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...identity,...o})});
async function run(c){
 if(!c.n||c.pageId!==identity.pageId||c.timeOrigin!==identity.timeOrigin||c.ownerEpoch<latestEpoch||Date.now()>c.expiresAt)return;
 latestEpoch=c.ownerEpoch;const reply=o=>send({cmd:c.n,op:c.op,ownerEpoch:c.ownerEpoch,...o});
 if(c.op==='reset'){
  const since=log.length;clickDelay=c.clickDelay??0;el.input.value=c.seed;el.textarea.value=c.seed;el.editable.textContent=c.seed;counter=0;el.out.textContent='${COUNTER_PREFIX}0: start';
  for(const k of ['input','textarea','editable','out'])note(k,'reset');
  if(c.focus==='btn')document.getElementById('btn').focus();else caretEnd(c.focus);
  const rect=c.focus==='btn'?null:el[c.focus].getBoundingClientRect();
  await reply({...state(since),rect:rect&&{x:rect.x,y:rect.y,width:rect.width,height:rect.height}});return;
 }
 if(c.op==='read'){await reply(state(c.since));return}
}
(async()=>{await send({op:'ready',at:Date.now(),visibility:document.visibilityState});for(;;){try{const r=await fetch('/cmd?pageId='+identity.pageId+'&timeOrigin='+identity.timeOrigin,{cache:'no-store'});const c=await r.json();if(!c.n){await new Promise(r=>setTimeout(r,100));continue}try{await run(c)}catch(error){await send({cmd:c.n,op:c.op,ownerEpoch:c.ownerEpoch,error:String(error),at:Date.now()})}}catch{await new Promise(r=>setTimeout(r,100))}}})();
</script></body></html>`;
}
