// The page-press gate's verdict (#654 phase 2(b), scripts/native-matrix/page-press-hosted.mjs): each requested phase
// judged on its own evidence (the high review of 1ae97833e..b1e1a5612, findings 7 and 8).
import assert from 'node:assert/strict';
import test from 'node:test';
import {expectFor, judgeFresh, phaseVerdicts, plannedDocumentTrials} from '../../scripts/native-matrix/page-press-hosted.mjs';

const trial = (over = {}) => ({app: 'chrome', kind: 'nav', evidence: 'pressed', misreport: false, ...over});
const documents = n => Array.from({length: n}, (_, i) => trial({app: i % 2 ? 'electron' : 'chrome', kind: ['nav', 'tab', 'remount'][i % 3]}));

test('a passing document-only run passes; missing evidence, a short run, an unpressed kind or a misreport fails it', () => {
  const planned = plannedDocumentTrials(2);
  assert.equal(planned, 2 * 3 * (4 + 4 + 2 + 2 + 2 + 2));
  const pass = phaseVerdicts({rows: [], fresh: [], documents: documents(planned)}, ['document'], {documentTrials: planned});
  assert.deepEqual(Object.keys(pass), ['document'], 'only the requested phase is judged');
  assert.equal(pass.document.pass, true);
  const declined = documents(planned).map((r, i) => (i < 20 ? {...r, evidence: 'declined'} : r));
  assert.equal(phaseVerdicts({rows: [], fresh: [], documents: declined}, ['document'], {documentTrials: planned}).document.pass, true, 'a genuine decline is evidence');
  for (const [why, rows] of [['missing evidence', documents(planned).map((r, i) => (i === 3 ? {...r, evidence: 'missing'} : r))],
    ['a short run', documents(planned - 1)], ['a misreport', documents(planned).map((r, i) => (i === 5 ? {...r, misreport: true} : r))],
    ['a kind never pressed', documents(planned).map(r => (r.app === 'chrome' && r.kind === 'tab' ? {...r, evidence: 'declined'} : r))]]) {
    assert.equal(phaseVerdicts({rows: [], fresh: [], documents: rows}, ['document'], {documentTrials: planned}).document.pass, false, why);
  }
});

test('the engine and fresh phases need their own rows, every one passing', () => {
  const none = phaseVerdicts({rows: [], fresh: [], documents: []}, ['engine', 'fresh'], {documentTrials: 0});
  assert.equal(none.engine.pass, false);
  assert.equal(none.fresh.pass, false);
  const ok = phaseVerdicts({rows: [{pass: true}], fresh: [{pass: true}, {pass: true}], documents: []}, ['engine', 'fresh'], {documentTrials: 0});
  assert.equal(ok.engine.pass && ok.fresh.pass, true);
});

test('a fresh trial: route 4 for the fresh reason first, AXPress after, each delivered once', () => {
  const page = {once: true, counts: {}};
  const good = {first: {answer: {ok: true, inputRoute: 4, pressRouteDeclined: 'fresh'}, page, windows: {frontAfter: 7}},
    second: {answer: {ok: true, pressRoute: 'axpress'}, page, windows: {kept: true}}};
  assert.deepEqual(judgeFresh(good, 7), []);
  assert.equal(judgeFresh({...good, first: {...good.first, answer: {ok: true, inputRoute: 3, pressRoute: 'axpress'}}}, 7).length, 1);
  assert.equal(judgeFresh({...good, second: undefined}, 7).length, 3);
});

test('the titled Electron fixture keeps route 3, the agent\'s point kept for a cell that names one', () => {
  assert.deepEqual(expectFor('electron', 'gallery'), {route: 'route3', point: 'gimg', picked: 'gimg'});
  assert.deepEqual(expectFor('frameless', 'gallery'), {route: 'route4', declined: 'imageDelegated', point: 'gimg', picked: 'gimg'});
});

test('unknown, empty or repeated phase names are refused before the gate starts', async () => {
  const {parsePhases} = await import('../../scripts/native-matrix/page-press-hosted.mjs');
  assert.deepEqual(parsePhases(undefined), ['engine', 'fresh', 'document']);
  assert.deepEqual(parsePhases('document'), ['document']);
  for (const bad of ['', 'engine,', 'docs', 'engine,engine']) assert.throws(() => parsePhases(bad), /--phases takes/, bad);
});

test('a gallery cell passes only when its listener read the image itself', async () => {
  const {judgeCell} = await import('../../scripts/native-matrix/page-press-hosted.mjs');
  const cell = picked => judgeCell({expect: expectFor('chrome', 'lgallery'), person: 7, picked, page: {once: true, counts: {}, elsewhere: []},
    windows: {frontAfter: 7}, answer: {ok: true, meta: {inputRoute: 4, foregroundReason: 'autoForeground', pressRouteDeclined: 'imageDelegated'}}});
  assert.equal(cell(['limg']).pass, true);
  assert.equal(cell(['lgallery']).pass, false, 'the list item as the target: a press on the item');
  assert.equal(cell([]).pass, false);
});
