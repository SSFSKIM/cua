// The fixture's preload: the page reports its focus events to the main process's counters (./counters.js) through one
// bridged function; on the key-log page (./keylog.js, ./main.js --cua-fixture-page=keylog) it also sends its log lines
// and receives the harness's control requests. Nothing else crosses.
const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('cuaFixture', {
  count: event => ipcRenderer.send('cua-fixture:count', String(event)),
  keylog: line => ipcRenderer.send('cua-fixture:keylog', String(line)),
  onControl: handle => { ipcRenderer.on('cua-fixture:control', (_event, request) => handle(request)); },
});
