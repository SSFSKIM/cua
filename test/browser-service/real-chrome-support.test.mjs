// The real-Chrome helper's cleanup (support/real-chrome.mjs waitForExit): it returns once Chrome has exited, by a code
// or by a signal, and never waits past its bound for an exit that already happened.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {waitForExit} from './support/real-chrome.mjs';

// A ChildProcess stand-in that has already exited: its 'exit' event fired before anyone listened.
const exited = ({exitCode = null, signalCode = null}) => Object.assign(new EventEmitter(), {exitCode, signalCode, kill: () => false});

test('a Chrome that already exited by a signal is not waited for', {timeout: 5000}, async () => {
  const started = Date.now();
  await waitForExit(exited({signalCode: 'SIGTERM'}), {killAfterMs: 100, boundMs: 500});
  assert.ok(Date.now() - started < 400, `${Date.now() - started} ms`);
});

test('a Chrome that already exited with a code is not waited for', {timeout: 5000}, async () => {
  const started = Date.now();
  await waitForExit(exited({exitCode: 0}), {killAfterMs: 100, boundMs: 500});
  assert.ok(Date.now() - started < 400, `${Date.now() - started} ms`);
});

test('a Chrome that neither exits nor dies is waited for only up to the bound, after the kill', {timeout: 5000}, async () => {
  let killed = null;
  const child = Object.assign(new EventEmitter(), {exitCode: null, signalCode: null, kill: signal => { killed = signal; return true; }});
  const started = Date.now();
  await waitForExit(child, {killAfterMs: 100, boundMs: 500});
  assert.equal(killed, 'SIGKILL');
  const took = Date.now() - started;
  assert.ok(took >= 450 && took < 1500, `${took} ms`);
});

test('a Chrome that exits while waited for ends the wait at its exit', {timeout: 5000}, async () => {
  const child = Object.assign(new EventEmitter(), {exitCode: null, signalCode: null, kill: () => true});
  setTimeout(() => { child.signalCode = 'SIGTERM'; child.emit('exit', null, 'SIGTERM'); }, 50);
  const started = Date.now();
  await waitForExit(child, {killAfterMs: 1000, boundMs: 2000});
  assert.ok(Date.now() - started < 500, `${Date.now() - started} ms`);
});
