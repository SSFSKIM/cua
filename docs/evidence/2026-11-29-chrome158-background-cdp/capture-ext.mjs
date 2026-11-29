#!/usr/bin/env node
// #610 (ruling 1304): a run-owned build of cua's extension that may ask Chrome for a tab capture.
//   node capture-ext.mjs <cua checkout> <out dir>      prints {"id": "<extension id>", "dir": "<out dir>"}
// It copies <checkout>/extension into <out dir> and changes the copy, never the repository's extension:
//   - the manifest's `key` becomes the public half of an RSA key made here; the private half is never written
//     anywhere, since an unpacked load needs none. The owner's key is not read and the extension is not packed.
//   - the permissions gain `tabCapture` and `offscreen`.
//   - background.js gains globalThis.__cua610: start(tabId, video) asks chrome.tabCapture.getMediaStreamId
//     ({targetTabId}) from the service worker, with no click of anybody's, and hands the id to an offscreen document
//     (offscreen.html) whose getUserMedia holds the stream; stop(tabId); popup() calls chrome.action.openPopup();
//     captured() lists chrome.tabCapture.getCapturedTabs(). Every failure is returned with the step and Chrome's
//     own words.
// The id differs from cua's, so the run adds it to its own native-messaging manifest (hosted-macos.sh).
import {cpSync, readFileSync, writeFileSync, appendFileSync, existsSync} from 'node:fs';
import {generateKeyPairSync} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const [root, out] = process.argv.slice(2);
if (!root || !out || existsSync(out)) { process.stderr.write('usage: node capture-ext.mjs <cua checkout> <new out dir>\n'); process.exit(2); }
const {extensionIdFromKey} = await import(pathToFileURL(join(root, 'src/chrome/extension.mjs')).href);
cpSync(join(root, 'extension'), out, {recursive: true});
const key = generateKeyPairSync('rsa', {modulusLength: 2048}).publicKey.export({type: 'spki', format: 'der'}).toString('base64');
const manifestPath = join(out, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.key = key;
manifest.name = 'cua (run-owned capture build, #610)';
manifest.permissions = [...new Set([...manifest.permissions, 'tabCapture', 'offscreen'])];
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
appendFileSync(join(out, 'background.js'), `
// --- #610, run-owned capture build only (capture-ext.mjs) ----------------------------------------------------------
globalThis.__cua610 = {
  async start(tabId, video) {
    let streamId;
    try { streamId = await chrome.tabCapture.getMediaStreamId({targetTabId: tabId}); }
    catch (error) { return {ok: false, step: 'chrome.tabCapture.getMediaStreamId', error: String(error?.message ?? error)}; }
    try {
      if (!(await chrome.offscreen.hasDocument()))
        await chrome.offscreen.createDocument({url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'holds the tab capture of #610'});
    } catch (error) { return {ok: false, step: 'chrome.offscreen.createDocument', error: String(error?.message ?? error)}; }
    try { return await chrome.runtime.sendMessage({type: 'cua610.capture.start', tabId, streamId, video}); }
    catch (error) { return {ok: false, step: 'offscreen message', error: String(error?.message ?? error)}; }
  },
  async stop(tabId) {
    try { return await chrome.runtime.sendMessage({type: 'cua610.capture.stop', tabId}); }
    catch (error) { return {ok: false, step: 'offscreen message', error: String(error?.message ?? error)}; }
  },
  async popup() {
    try { await chrome.action.openPopup(); return {ok: true}; }
    catch (error) { return {ok: false, error: String(error?.message ?? error)}; }
  },
  async captured() {
    try { return await chrome.tabCapture.getCapturedTabs(); }
    catch (error) { return {error: String(error?.message ?? error)}; }
  },
};
`);
writeFileSync(join(out, 'offscreen.html'), '<!doctype html><meta charset="utf-8"><title>cua610 capture</title><script src="offscreen.js"></script>\n');
writeFileSync(join(out, 'offscreen.js'), `// #610, run-owned capture build only: holds each tab's capture stream until it is stopped.
'use strict';
const streams = new Map();
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'cua610.capture.start') {
    navigator.mediaDevices.getUserMedia({audio: false, video: {mandatory: {chromeMediaSource: 'tab', chromeMediaSourceId: message.streamId, ...message.video}}}).then(stream => {
      streams.set(message.tabId, stream);
      const track = stream.getVideoTracks()[0];
      sendResponse({ok: true, settings: track?.getSettings() ?? null, label: track?.label ?? null});
    }, error => sendResponse({ok: false, step: 'getUserMedia', error: error.name + ': ' + error.message}));
    return true;
  }
  if (message?.type === 'cua610.capture.stop') {
    const stream = streams.get(message.tabId);
    for (const track of stream?.getTracks() ?? []) track.stop();
    streams.delete(message.tabId);
    sendResponse({ok: stream !== undefined});
  }
  return false;
});
`);
process.stdout.write(JSON.stringify({id: extensionIdFromKey(key), dir: out}) + '\n');
