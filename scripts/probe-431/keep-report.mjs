// #521's keep gate verdict (./keep-gate.sh): one lane's published run (status.json, summary.json, rows.json under <dir>)
// judged by the kit's own `keptAsMain` (check.mjs `gates`), which run.mjs computed in `qualify` mode: every row of this
// checkout's head (`fix`) is the verdict of its paired main row, kept and landed, with enough usable pairs per unit; and
// `noWrongTarget`. Writes <dir>/report.md and report.json and prints the per-unit table.
//   node scripts/probe-431/keep-report.mjs <dir>
// Exit 0 PASS; 1 a regression (a head row refused, landed elsewhere, or answered other than its main row where main kept
// and landed); 3 a run too invalid to judge (aborted, short of coverage or usable pairs, or a main baseline that did not
// keep and land); 2 nothing published.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {UNITS,unitKey} from './cells.mjs';

const dir=process.argv[2];
const load=f=>existsSync(join(dir,f))?JSON.parse(readFileSync(join(dir,f),'utf8')):null;
const status=load('status.json'),summary=load('summary.json')??{};
const fmt=o=>Object.entries(o??{}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k} ${v}`).join(', ')||'–';

export function verdictOf(status){
  if(!status)return {result:'NO RUN',code:2,why:['no status.json: the harness failed before publishing']};
  const keep=status.gates?.keptAsMain,wrong=status.gates?.noWrongTarget,why=[];
  if(!keep)return {result:'INVALID',code:3,why:[`no qualification gates (abort ${status.abort??'none'}, step ${status.abortStep??'-'})`]};
  // A regression: this head refused, answered otherwise, or reached another control where its main row kept and landed.
  if(keep.refusedWhereMainKept>0)why.push(`${keep.refusedWhereMainKept} head rows refused where main kept and landed`);
  if(keep.differ>0)why.push(`${keep.differ} head rows answered other than their main row`);
  if(wrong&&!wrong.pass)why.push(`${wrong.wrong} head rows reached another control`);
  if(why.length)return {result:'FAIL',code:1,why};
  const invalid=[];
  if(status.abort)invalid.push(`aborted: ${status.abort} (${status.abortStep ?? '-'})`);
  if(!status.gates.coverage?.pass)invalid.push('coverage short of the kit bar (every planned row run, 80% valid per unit and head)');
  if(keep.thin?.length)invalid.push(`fewer than ${keep.minPairs} usable pairs: ${keep.thin.join(', ')}`);
  if(keep.mainNotKept>0)invalid.push(`main's own baseline: ${keep.mainNotKept} rows not kept and landed`);
  if(keep.fixNotKept>0)invalid.push(`${keep.fixNotKept} head rows not kept and landed (each matched its main row)`);
  if(invalid.length)return {result:'INVALID',code:3,why:invalid};
  return {result:'PASS',code:0,why:[`${keep.paired} pairs: every head row kept and landed as its main row`]};
}

const v=verdictOf(status);
const lines=[`# #431's keep cells, main ${status?.refs?.main?.slice(0,12)??'?'} against this head ${status?.refs?.fix?.slice(0,12)??'?'}, lane ${status?.lane??'?'}: ${v.result}`,'',
  ...v.why.map(w=>`- ${w}`),'',
  `- ${status?.version??'?'}; presentation ${status?.presentation??'?'}${status?.foregroundFallback?` (fallback ${status.foregroundFallback})`:''}; macOS ${status?.os??'?'}, image ${status?.image??'?'}`,
  `- rows ${status?.completed??0}/${status?.planned??0}; invalid ${fmt(status?.invalid)}`,'',
  '| Unit | main (valid/rows: verdicts) | head (valid/rows: verdicts) | head guard reasons | identity main / head |','|---|---|---|---|---|'];
for(const u of UNITS){
  const m=summary[`main|${unitKey(u)}`],f=summary[`fix|${unitKey(u)}`];
  if(!m&&!f)continue;
  // The identity says which path kept the row: `recreated` is #296's re-created match, the one #521 changes.
  lines.push(`| ${unitKey(u)} | ${m?`${m.valid}/${m.rows}: ${fmt(m.verdicts)}`:'–'} | ${f?`${f.valid}/${f.rows}: ${fmt(f.verdicts)}`:'–'} | ${f?fmt(f.reason):'–'} | ${m?fmt(m.identity):'–'} / ${f?fmt(f.identity):'–'} |`);
}
const ms=status?.gates?.guardMs;
if(ms)lines.push('',`stalePoint.ms p50 / p95 / max: main ${ms.main?`${ms.main.p50} / ${ms.main.p95} / ${ms.main.max}`:'–'}; head ${ms.fix?`${ms.fix.p50} / ${ms.fix.p95} / ${ms.fix.max}`:'–'}`);
const keep=status?.gates?.keptAsMain;
if(keep){const {examples,reasonExamples,notKeptExamples,...rest}=keep;lines.push('',`keptAsMain: ${JSON.stringify(rest)}`);if(notKeptExamples?.length)lines.push(`not kept: ${JSON.stringify(notKeptExamples)}`);if(examples?.length)lines.push(`differ: ${JSON.stringify(examples)}`);}
const text=`${lines.join('\n')}\n`;
writeFileSync(join(dir,'report.md'),text);
writeFileSync(join(dir,'report.json'),`${JSON.stringify({...v,status},null,2)}\n`);
process.stdout.write(text);
process.exitCode=v.code;
