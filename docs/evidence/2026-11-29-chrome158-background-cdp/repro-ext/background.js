// Click the toolbar button while an http(s) page of another site than BACK_URL is the active tab. The extension
// opens BACK_URL in a background tab, attaches chrome.debugger to both, turns focus emulation on for the background
// one (as automation does), waits, then times the same trivial command on each in turn. Results go to this service
// worker's console (chrome://extensions, "service worker") and to the button's tooltip.
const BACK_URL = 'https://example.com/';   // another site than the tab in front, so the two cannot share a process
const ROUNDS = 200;          // commands per tab
const SETTLE_MS = 15000;     // after the background tab has loaded: past any loading boost
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function timed(tabId) {
  const started = performance.now();
  await chrome.debugger.sendCommand({tabId}, 'Runtime.evaluate', {expression: '1 + 1', returnByValue: true});
  return performance.now() - started;
}

function summary(ms) {
  const sorted = [...ms].sort((a, b) => a - b);
  const at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    n: sorted.length,
    'median ms': +at(0.5).toFixed(1),
    'p95 ms': +at(0.95).toFixed(1),
    'max ms': +sorted.at(-1).toFixed(1),
    '>= 250 ms': sorted.filter(v => v >= 250).length,
    '>= 1 s': sorted.filter(v => v >= 1000).length,
  };
}

async function run(front) {
  const back = await chrome.tabs.create({url: BACK_URL, active: false, windowId: front.windowId});
  while ((await chrome.tabs.get(back.id)).status !== 'complete') await sleep(100);
  for (const tabId of [front.id, back.id]) await chrome.debugger.attach({tabId}, '1.3');
  try {
    await chrome.debugger.sendCommand({tabId: back.id}, 'Emulation.setFocusEmulationEnabled', {enabled: true});
    await sleep(SETTLE_MS);
    const state = await chrome.debugger.sendCommand({tabId: back.id}, 'Runtime.evaluate',
      {expression: 'document.visibilityState + ", focused " + document.hasFocus()', returnByValue: true});
    const times = {front: [], background: []};
    for (let i = 0; i < ROUNDS; i++) {
      times.front.push(await timed(front.id));
      times.background.push(await timed(back.id));
    }
    const result = {front: summary(times.front), background: summary(times.background)};
    console.log(`background tab reads: ${state.result.value}`);
    console.table(result);
    await chrome.action.setTitle({title: JSON.stringify(result)});
    return result;
  } finally {
    for (const tabId of [front.id, back.id]) await chrome.debugger.detach({tabId}).catch(() => {});
    await chrome.tabs.remove(back.id).catch(() => {});
  }
}

chrome.action.onClicked.addListener(tab => { run(tab).catch(error => console.error(error)); });
globalThis.run = run;        // for a run without a click: run(await chrome.tabs.get(<id>)) from this console
