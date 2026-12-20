// #709's keep gate verdict (./keep-gate.sh): one lane's published run (status.json, config.json and rows.json under
// <dir>), judged here pair by pair over every unit of the run's cells, the kit's report-only cost cells included
// (`tipremount` and `twinunder` are the ones whose control beneath is re-created): every valid row of this checkout's
// head (`fix`) answers as its paired main row, the verdict and the guard's reason alike (an attested failed observation
// or unguarded row included), with enough pairs in which both guards judged the overlay; and no head row's click (valid
// or invalidated, which keeps its page log) reaches a control that no valid main row of its unit reached. Two heads
// refusing alike pass: the keep set is main's, whatever it is. Writes <dir>/report.md and report.json and prints the
// per-unit table, with the control beneath each head's guard judged (`role:identity`, `!` where #521's label veto made
// the refusal).
//   node scripts/probe-433/keep-report.mjs <dir>
// Exit 0 PASS; 1 a regression (a head row answered otherwise, or reached another control); 3 a run too invalid to judge
// (aborted, short of the kit's coverage bar, or short of usable pairs); 2 nothing published.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {unitKey,unitsForLane} from './cells.mjs';
import {eventsOf,VALID_BAR,MIN_PAIRS} from './check.mjs';

const tally=list=>list.reduce((o,k)=>(o[k]=(o[k]??0)+1,o),{});
const fmt=o=>Object.entries(o??{}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k} ${v}`).join(', ')||'–';
const answer=r=>`${r.verdict}/${r.guard?.reason??'-'}`;
const reached=r=>eventsOf(r).map(e=>e.link).filter(l=>l!=='none');
const beneath=r=>r.guard?.underlyingRole?`${r.guard.underlyingRole}:${r.guard.underlyingIdentity??'none'}${r.guard.labelUnverified?'!':''}`:'none';

export function judgeKeep({status,config={},rows=[]}){
  if(!status)return {result:'NO RUN',code:2,why:['no status.json: the harness failed before publishing'],units:[]};
  const units=unitsForLane(config.cells??'',status.lane);
  const per=units.map(u=>{
    const key=unitKey(u),of=h=>rows.filter(r=>r.head===h&&unitKey(r)===key);
    const main=of('main').filter(r=>r.valid),fix=of('fix').filter(r=>r.valid),mate=new Map(main.map(r=>[r.rep,r]));
    // Every valid pair is compared, an attested failed observation or a guard that never judged the overlay included
    // (the kit marks those rows valid where the page attested); only a pair in which both heads' guards judged the
    // recorded overlay (`no-guard`, `misplaced` and `observe-failed` aside) counts as evidence toward the bar.
    const paired=fix.filter(r=>mate.has(r.rep));
    const judged=r=>!['observe-failed','no-guard','misplaced'].includes(r.verdict)&&!!r.guard;
    const usable=paired.filter(r=>judged(r)&&judged(mate.get(r.rep)));
    const differ=paired.filter(r=>answer(r)!==answer(mate.get(r.rep)))
      .map(r=>({rep:r.rep,main:answer(mate.get(r.rep)),head:answer(r),beneath:beneath(r)}));
    const seen=new Set(main.flatMap(reached));
    const beyond=[...new Set(of('fix').flatMap(reached))].filter(l=>!seen.has(l));
    return {unit:key,planned:status.coverageDetail?.[`fix/${key}`]?.planned??0,usable:usable.length,differ,beyond,
      main:tally(main.map(answer)),head:tally(fix.map(answer)),beneathMain:tally(main.map(beneath)),beneathHead:tally(fix.map(beneath))};
  });
  const differ=per.flatMap(u=>u.differ.map(d=>({unit:u.unit,...d})));
  const why=[];
  if(differ.length)why.push(`${differ.length} head rows answered other than their main row (verdict or guard reason)`);
  const beyond=per.filter(u=>u.beyond.length);
  if(beyond.length)why.push(`head clicks reached controls no main row of their unit reached: ${beyond.map(u=>`${u.unit} ${u.beyond.join('+')}`).join(', ')}`);
  if(why.length)return {result:'FAIL',code:1,why,units:per,differ};
  const invalid=[];
  if(!units.length)invalid.push('no unit of the run\'s cells on this lane');
  if(status.abort)invalid.push(`aborted: ${status.abort} (${status.abortStep??'-'})`);
  // Every planned row ran, and each unit of each head kept the kit's valid bar, the report-only units included.
  const short=Object.entries(status.coverageDetail??{}).filter(([,p])=>p.ran<p.planned||p.valid<VALID_BAR*p.planned).map(([k])=>k);
  if(short.length)invalid.push(`coverage short of the kit bar: ${short.join(', ')}`);
  // The kit's usable-pairs bar for a run of these repetitions (check.mjs `judge`); a unit never planned has none.
  const thin=per.filter(u=>u.planned===0||u.usable<Math.min(MIN_PAIRS,Math.ceil(VALID_BAR*u.planned)));
  if(thin.length)invalid.push(`too few usable pairs: ${thin.map(u=>`${u.unit} ${u.usable}`).join(', ')}`);
  if(invalid.length)return {result:'INVALID',code:3,why:invalid,units:per,differ};
  return {result:'PASS',code:0,units:per,differ,
    why:[`${per.reduce((n,u)=>n+u.usable,0)} pairs over ${per.length} units: every head row answered as its main row, reason included`]};
}

if(process.argv[1]?.endsWith('/keep-report.mjs')){
  const dir=process.argv[2];
  const load=f=>existsSync(join(dir,f))?JSON.parse(readFileSync(join(dir,f),'utf8')):null;
  const status=load('status.json'),v=judgeKeep({status,config:load('config.json')??{},rows:load('rows.json')??[]});
  const lines=[`# #433's and #442's overlay cells, main ${status?.refs?.main?.slice(0,12)??'?'} against this head ${status?.refs?.fix?.slice(0,12)??'?'}, lane ${status?.lane??'?'}: ${v.result}`,'',
    ...v.why.map(w=>`- ${w}`),'',
    `- ${status?.version??'?'}; presentation ${status?.presentation??'?'}${status?.foregroundFallback?` (fallback ${status.foregroundFallback})`:''}; hits ${status?.hits??'?'}; macOS ${status?.os??'?'}, image ${status?.image??'?'}`,
    `- rows ${status?.completed??0}/${status?.planned??0}; invalid ${fmt(status?.invalid)}`,'',
    '| Unit | pairs | main: verdict/reason | head: verdict/reason | control beneath main / head |','|---|---|---|---|---|',
    ...v.units.map(u=>`| ${u.unit} | ${u.usable} | ${fmt(u.main)} | ${fmt(u.head)} | ${fmt(u.beneathMain)} / ${fmt(u.beneathHead)} |`)];
  if(v.differ?.length)lines.push('',`differ: ${JSON.stringify(v.differ.slice(0,40))}`);
  const ms=status?.gates?.guardMs;
  if(ms)lines.push('',`stalePoint.ms p50 / p95 / max: main ${ms.main?`${ms.main.p50} / ${ms.main.p95} / ${ms.main.max}`:'–'}; head ${ms.fix?`${ms.fix.p50} / ${ms.fix.p95} / ${ms.fix.max}`:'–'}`);
  const text=`${lines.join('\n')}\n`;
  writeFileSync(join(dir,'report.md'),text);
  writeFileSync(join(dir,'report.json'),`${JSON.stringify({...v,status},null,2)}\n`);
  process.stdout.write(text);
  process.exitCode=v.code;
}
