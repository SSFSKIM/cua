// The lane's give-up point (#612; scripts/native-matrix/lane.mjs laneLimitMs, requestWithin): cua's engine requests run
// under the REPL's suspended timeout, so a cell's own 60 s never spends them, and each has its own bound (the engine's
// deadline, 120 s, plus the client's grace). The lane waits for a call as long as the cell's own time and one engine
// request together, plus a margin, so the harness never gives up while cua is still within its bound; the cell's own
// timeout_ms and every judged timing are unchanged. A call the lane gave up on is still listened to: whether it answered
// later, when, and with what (ok or an error name, never a value) is kept for the stop's capture.
import {test, mock} from 'node:test';
import assert from 'node:assert/strict';
import {DEADLINE_GRACE_MS, DEFAULT_DEADLINE_MS} from '../../src/services/engine/client.mjs';
import {CELL_MS, ENGINE_REQUEST_BOUND_MS, LANE_MARGIN_MS, LaneTimeout, laneLimitMs, requestWithin} from '../../scripts/native-matrix/lane.mjs';

test('the lane limit is the cell\'s own time plus one engine request\'s bound plus a margin of at least 10 s, never a literal', () => {
  assert.equal(ENGINE_REQUEST_BOUND_MS, DEFAULT_DEADLINE_MS + DEADLINE_GRACE_MS);
  assert.ok(LANE_MARGIN_MS >= 10_000);
  assert.equal(laneLimitMs(CELL_MS), CELL_MS + DEFAULT_DEADLINE_MS + DEADLINE_GRACE_MS + LANE_MARGIN_MS);
  assert.ok(laneLimitMs(CELL_MS) > ENGINE_REQUEST_BOUND_MS + 10_000, 'past an engine call\'s bound and its margin');
});

// A client whose tools/call answers after `afterMs` (never, when null) with `result`.
const clientAnswering = (afterMs, result = {content: [], _meta: {}}) => ({
  sent: [],
  request(method, params, timeoutMs) {
    this.sent.push({method, timeoutMs});
    return new Promise(resolve => { if (afterMs !== null) setTimeout(() => resolve(result), afterMs); });
  },
});

test('a call that answers at 100 s is not timed out; one that never answers times out at the derived limit, its record kept', async () => {
  mock.timers.enable({apis: ['setTimeout', 'Date']});
  try {
    const limit = laneLimitMs(CELL_MS);
    const slow = clientAnswering(100_000);
    const answered = requestWithin(slow, 'tools/call', {}, limit);
    mock.timers.tick(100_000);
    assert.ok(await answered, 'answered within the limit');
    assert.ok(slow.sent[0].timeoutMs > limit, 'the client itself keeps listening past the lane\'s limit');

    const silent = clientAnswering(null);
    let failed = null;
    const pending = requestWithin(silent, 'tools/call', {}, limit).catch(error => { failed = error; });
    mock.timers.tick(limit - 1);
    await Promise.resolve();
    assert.equal(failed, null, 'not before the limit');
    mock.timers.tick(1);
    await pending;
    assert.ok(failed instanceof LaneTimeout);
    assert.match(failed.message, /^MCP tools\/call timed out after \d+ s \(the lane's limit\)$/);
    assert.deepEqual([failed.call.limitMs, failed.call.answered, failed.call.durationMs], [limit, false, null]);
    assert.equal(typeof failed.call.sentAt, 'string');
  } finally { mock.timers.reset(); }
});

test('a call the lane gave up on is still listened to: a late answer is recorded with its time and its outcome alone', async () => {
  mock.timers.enable({apis: ['setTimeout', 'Date']});
  try {
    const limit = laneLimitMs(CELL_MS);
    const late = clientAnswering(limit + 5_000, {isError: true, content: [{type: 'text', text: 'the document text'}], _meta: {'cua/errorName': 'timeoutReached'}});
    let failed = null;
    const pending = requestWithin(late, 'tools/call', {}, limit).catch(error => { failed = error; });
    mock.timers.tick(limit);
    await pending;
    assert.equal(failed.call.answered, false);
    mock.timers.tick(5_000);
    await failed.call.settled;
    assert.deepEqual([failed.call.answered, failed.call.durationMs, failed.call.answer], [true, limit + 5_000, {ok: false, errorName: 'timeoutReached'}]);
    assert.ok(!JSON.stringify(failed.call).includes('document text'), 'never a value');
  } finally { mock.timers.reset(); }
});
