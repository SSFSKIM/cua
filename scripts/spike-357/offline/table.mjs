#!/usr/bin/env node
// Spike #357's tables from downloaded rows (offline; reads files only):
//   node scripts/spike-357/offline/table.mjs <rows.jsonl>... [--json <out.json>]
// A trial's tree is stale when the document held one value throughout the observation (no change between its call and
// its answer) and the tree's value for the target (the model's reading: a text area's Markdown when present) differs.
// Its pixels are stale when the document held still from the observation's call to the reference's answer and the
// field's region of the observation's screenshot differs from the reference's (more than PIX_FLOOR pixels past the
// tool's threshold). Each stale tree is attributed by the engine's fresh read of the same element after the walk.
import * as fs from 'node:fs';

const args = process.argv.slice(2), jsonAt = args.indexOf('--json');
const jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const files = args.filter((a, i) => jsonAt < 0 || (i !== jsonAt && i !== jsonAt + 1));
const PIX_FLOOR = Number(process.env.PIX_FLOOR ?? 0);
const norm = v => (typeof v === 'string' ? v.replace(/ /g, ' ').replace(/\n+$/, '') : v);
const pct = (xs, p) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; return a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)]; };
const r1 = x => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
// The exact one-sided 95% upper bound on a rate with k events in n trials (Clopper-Pearson; k = 0 gives 1 - 0.05^(1/n)).
function upper95(k, n) {
  if (n === 0) return null;
  if (k === 0) return 1 - Math.pow(0.05, 1 / n);
  let lo = k / n, hi = 1;
  const tail = p => { let s = 0, t = Math.pow(1 - p, n); for (let i = 0; i <= k; i++) { s += t; t = t * (n - i) / (i + 1) * p / (1 - p); } return s; };
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (tail(mid) > 0.05) lo = mid; else hi = mid; }
  return hi;
}

const rows = files.flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
const modelValue = n => (n ? (n.role === 'AXTextArea' && typeof n.valueMarkdown === 'string' ? n.valueMarkdown.replace(/[`*_]/g, '') : n.value) : undefined);
function valueAt(timeline, t) { let v; for (const e of timeline) { if (e.at <= t) v = e.v; else break; } return v; }
const changesIn = (timeline, a, b) => timeline.filter(e => e.why !== 'reset' && e.at > a && e.at <= b);
function judge(r) {
  if (!r.valid) return {valid: false};
  const o = r.obs, sp = o.spike357 ?? {}, tl = r.timeline ?? [];
  const reused = o.timings?.settleTreeReused === true;
  // The tree's reads began at the settle's last busy walk when it was reused, else at the observation's walk.
  const readStart = reused ? sp.busyWalkStartedAt : sp.walkStartedAt;
  const docAtReturn = valueAt(tl, o.tRet), target = (o.targets ?? [])[0], tree = modelValue(target);
  const differs = norm(tree) !== norm(docAtReturn) || norm(target?.value) !== norm(docAtReturn);
  const changedDuringRead = changesIn(tl, readStart, o.tRet).length > 0;
  const treeClass = !differs ? 'fresh' : changedDuringRead ? 'raced' : 'stale';
  const lastChange = tl.filter(e => e.why !== 'reset').map(e => e.at).sort((a, b) => b - a)[0] ?? null;
  const fresh = (sp.fresh ?? []).find(f => (target?.description && f.description === target.description) || (target?.role === 'AXStaticText' && typeof f.cached === 'string' && f.cached.startsWith('Counter ')) || (r.app === 'textedit' && f.role === 'AXTextArea'));
  const freshMatchesDoc = fresh ? norm(fresh.fresh) === norm(docAtReturn) : null;
  // Pixels: judged against the reference when the document held still from the capture's start to the reference.
  const captureStart = o.timings?.spike357CaptureStartedAt ?? null;
  // A blank capture (Safari's web content on the hosted image): the pre-action crop shows no ink though the field held text.
  const blank = r.pix?.preRef ? r.pix.preRef.inkA === 0 : null;
  const pixJudgeable = captureStart !== null && changesIn(tl, captureStart, r.ref.tRet).length === 0 && r.pix?.obsRef && !blank;
  const pixDiff = r.pix?.obsRef?.diff ?? null;
  return {
    valid: true, treeClass, treeStale: treeClass === 'stale', raced: treeClass === 'raced', pixStale: pixJudgeable ? pixDiff > PIX_FLOOR : null, pixDiff,
    pixRaced: captureStart !== null && changesIn(tl, captureStart, r.ref.tRet).length > 0,
    reused, wouldReuse: sp.wouldReuse ?? null,
    attribution: treeClass === 'fresh' ? null : fresh == null ? 'unknown' : freshMatchesDoc ? (reused ? 'reused-settle-tree' : 'walk-read-before-change') : 'app-ax-behind-document',
    cachedMatchesFresh: fresh ? norm(fresh.cached) === norm(fresh.fresh) : null,
    effectLanded: r.judge.finalMatchesExpected, actError: r.act?.error?.name ?? null, confirmed: r.act?.meta?.typeReadback?.confirmed ?? null,
    lateEffect: lastChange !== null && lastChange > o.tCall, effectAfterAnswerMs: lastChange === null ? null : lastChange - r.act.tRet,
    readAfterLastChangeMs: lastChange === null || !readStart ? null : readStart - lastChange,
    captureAfterLastChangeMs: lastChange === null || !captureStart ? null : captureStart - lastChange,
    preRefDiff: r.pix?.preRef?.diff ?? null, nullDiff: r.pix?.refRef2?.diff ?? null, blank,
    totalMs: o.timings?.totalMs ?? null, freshMs: sp.freshMs ?? 0, walkMs: o.timings?.walkMs ?? null, settleMs: o.timings?.settleMs ?? null,
    busyWalkMs: o.timings?.settleBusyWalkMs ?? null, rereadMs: o.timings?.spike357RereadMs ?? 0, wallMs: o.tRet - o.tCall, nodes: o.nodeCount,
    treeAgeAtCaptureMs: readStart && captureStart ? captureStart - readStart : null,
  };
}
const judged = rows.map(r => ({r, j: judge(r)}));
const key = (r, ...parts) => parts.map(p => r[p]).join(' ');
function group(by) {
  const g = new Map();
  for (const x of judged) { const k = key(x.r, ...by); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
function summary(xs) {
  const v = xs.filter(x => x.j.valid), stable = v.filter(x => x.j.treeClass !== 'raced'), pixJudged = v.filter(x => x.j.pixStale !== null);
  const stale = v.filter(x => x.j.treeStale).length, pixStale = pixJudged.filter(x => x.j.pixStale).length;
  const cost = v.map(x => x.j.totalMs - x.j.freshMs);
  return {n: xs.length, valid: v.length, judged: stable.length, treeStale: stale, treeStaleUpper95: r1(100 * upper95(stale, stable.length)),
    raced: v.filter(x => x.j.raced).length, lateEffects: v.filter(x => x.j.lateEffect).length, pixRaced: v.filter(x => x.j.pixRaced).length, pixJudged: pixJudged.length, pixStale, pixStaleUpper95: r1(100 * upper95(pixStale, pixJudged.length)),
    reused: v.filter(x => x.j.reused).length, wouldReuse: v.filter(x => x.j.wouldReuse).length,
    effectMissed: v.filter(x => x.j.effectLanded === false).length, actErrors: v.filter(x => x.j.actError).length,
    attribution: Object.fromEntries(Object.entries(v.filter(x => x.j.attribution).reduce((m, x) => ({...m, [x.j.attribution]: (m[x.j.attribution] ?? 0) + 1}), {}))),
    cachedNotFresh: v.filter(x => x.j.cachedMatchesFresh === false).length,
    p50: r1(pct(cost, 0.5)), p95: r1(pct(cost, 0.95)), walkP50: r1(pct(v.map(x => x.j.walkMs), 0.5)), walkP95: r1(pct(v.map(x => x.j.walkMs), 0.95)),
    wallP50: r1(pct(v.map(x => x.j.wallMs), 0.5)), wallP95: r1(pct(v.map(x => x.j.wallMs), 0.95)), nodesP50: pct(v.map(x => x.j.nodes), 0.5),
    nullJudged: v.filter(x => x.j.nullDiff !== null).length, nullNonzero: v.filter(x => (x.j.nullDiff ?? 0) > 0).length,
    sensitivity: (() => { const s = v.filter(x => x.j.pixStale !== null && x.j.effectLanded); return `${s.filter(x => x.j.preRefDiff > PIX_FLOOR).length}/${s.length}`; })(),
    blank: v.filter(x => x.j.blank).length,
    effectAfterAnswerP50: r1(pct(v.map(x => x.j.effectAfterAnswerMs), 0.5)), effectAfterAnswerP95: r1(pct(v.map(x => x.j.effectAfterAnswerMs), 0.95)),
    effectAfterAnswerMax: r1(Math.max(...v.map(x => x.j.effectAfterAnswerMs).filter(Number.isFinite))),
    readAfterLastChangeMin: r1(Math.min(...v.map(x => x.j.readAfterLastChangeMs).filter(Number.isFinite))),
    treeAgeAtCaptureP50: r1(pct(v.map(x => x.j.treeAgeAtCaptureMs), 0.5))};
}
const out = {
  byCell: Object.fromEntries(group(['app', 'placement', 'action', 'field', 'arm']).map(([k, xs]) => [k, summary(xs)])),
  byAppArm: Object.fromEntries(group(['app', 'arm']).map(([k, xs]) => [k, summary(xs)])),
  byAppPlacementArm: Object.fromEntries(group(['app', 'placement', 'arm']).map(([k, xs]) => [k, summary(xs)])),
  byAppAction: Object.fromEntries(group(['app', 'action', 'arm']).map(([k, xs]) => [k, summary(xs)])),
  byArm: Object.fromEntries(group(['arm']).map(([k, xs]) => [k, summary(xs)])),
  all: summary(judged),
  stale: judged.filter(x => x.j.treeStale || x.j.raced || x.j.pixStale).map(x => ({id: x.r.id, j: x.j, tree: x.r.judge.tree, doc: x.r.judge.docAtReturn, timeline: x.r.timeline, obs: {tCall: x.r.obs.tCall, tRet: x.r.obs.tRet, spike357: x.r.obs.spike357, captureStartedAt: x.r.obs.timings?.spike357CaptureStartedAt, captureEndedAt: x.r.obs.timings?.spike357CaptureEndedAt}, act: x.r.act, pix: x.r.pix, kept: x.r.keptShots})),
  invalid: judged.filter(x => !x.j.valid).map(x => ({id: x.r.id, problem: x.r.problem?.split('\n')[0]})),
};
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
const cols = ['n', 'valid', 'treeStale', 'treeStaleUpper95', 'raced', 'lateEffects', 'pixJudged', 'pixStale', 'pixRaced', 'reused', 'effectMissed', 'actErrors', 'p50', 'p95', 'walkP50', 'nullNonzero', 'sensitivity', 'blank', 'effectAfterAnswerMax', 'readAfterLastChangeMin'];
for (const section of (process.env.SECTIONS ?? 'byAppPlacementArm,byAppArm,byArm').split(',')) {
  console.log(`\n## ${section}\n| key | ${cols.join(' | ')} |\n|${['', ...cols].map(() => '---').join('|')}|`);
  for (const [k, s] of Object.entries(out[section])) console.log(`| ${k} | ${cols.map(c => s[c] ?? '-').join(' | ')} |`);
}
console.log(`\nstale rows: ${out.stale.length}; invalid rows: ${out.invalid.length}`);
for (const s of out.stale.slice(0, 20)) console.log(JSON.stringify({id: s.id, tree: s.tree, doc: s.doc, attribution: s.j.attribution, pixDiff: s.j.pixDiff}));
for (const s of out.invalid.slice(0, 20)) console.log('invalid', s.id, s.problem);
