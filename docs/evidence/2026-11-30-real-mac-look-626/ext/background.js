// #626 real-Mac look. Once per browser start: at +5 s a stand-in for the person's own Chrome window, at +15 s cua's
// window, both opened as cua's extension opens its window today: chrome.windows.create {focused: false, url}, no bounds.
let starting = false;   // the three calls below run together: only the first goes on
async function start() {
  if (starting) return;
  starting = true;
  if ((await chrome.storage.session.get('started')).started) return;
  await chrome.storage.session.set({started: true});
  const open = role => chrome.windows.create({focused: false, url: chrome.runtime.getURL(`probe.html?role=${role}`)});
  setTimeout(() => open('person'), 5000);
  setTimeout(() => open('cua'), 15000);
}
chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);
start();
