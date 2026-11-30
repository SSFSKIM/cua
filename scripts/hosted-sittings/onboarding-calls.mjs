// T3b's cells, run at every stage of the staged onboarding (./onboarding.mjs) and known to its judge
// (./onboarding-judge.mjs), which validates a cell sent under ruling 1316's exception against this definition, never
// against what a record says of it.
import {TEXTEDIT_BUNDLE} from '../accept/lib.mjs';

const BIND = `globalThis.app = await cua.getApp(${JSON.stringify(TEXTEDIT_BUNDLE)});`;
// `types: false`: the cell sends no key (a bind; a bind and a capture), the condition ruling 1316's exception needs. A
// cell that types leaves it out and keeps the strict front-and-key rule.
export const CALLS = Object.freeze([
  {id: 'accessibility', types: false, code: `${BIND}\nnodeRepl.write(JSON.stringify({onboarding: true, bound: true}));`},
  {id: 'screenRecording', types: false, capture: true, code: `${BIND}\nnodeRepl.write(JSON.stringify({onboarding: true, bytes: (await app.getScreenshot({emit: false})).length}));`},
].map(Object.freeze));
