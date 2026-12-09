// Ported from readable chatgpt-26.928.40906 BS:48758-48804 (kt, ta, af, wO and lf, the deadline arithmetic of CDP calls); see docs/doperpowers/specs/2026-10-13-own-browser-service-design.md "Porting".
// Also: the clamp qe (BS:18546-18549) and the budgets of zO (BS:49779, $O), YO (BS:50015), qO (BS:49621), ZO
// (BS:50034), pf/m1 (BS:50431, FJ) and n1 (BS:50226, uncapped).
//
// Every timeout a command has. The one departure from the vendor (the owner's ruling, the spec's "Lifted"): the clamp
// keeps the 3 s default but its maximum is 120 s, so a caller's timeoutMs raises a locator, wait or evaluate budget
// instead of only lowering it. A command's budget is a Deadline; every CDP call made for the command asks it for the
// time left, so the host's own timeout never outlasts the command.
//
// A Deadline is spent once its clock reaches the end or once a timer armed on it fires, whichever is first: Node can
// fire a timer while Date.now() still reads up to about 1 ms under the end it was set for, and a command answered
// "timeout" by that timer must not then pass a check of the same budget and act (a paste run after its timeout invites
// a retry that pastes twice). race and whenSpent arm their timers so; a wait whose timer answers for a budget that other
// work still checks arms it through them, not on a count of remaining() milliseconds of its own.
//
// Chrome's own time, apart from the page's (#623, rulings 1305 and 1306): a busy machine starves the renderer of a tab
// Chrome is not showing, and its commands then take 0.12 s at the median and single ones seconds. The page's numbers
// stay the vendor's (3 s an action, 5 s typing key by key, 10 s a load); Chrome gets numbers of its own. READY_MS
// readies a tab ahead of an action's budget (attach, setup, a document's first use of the locator engine); a locator
// command already sent when its budget ends is waited for up to LATE_ANSWER_MS more, with no new attempt; a click's
// cursor and events have CLICK_EVENTS_MS; a screenshot SCREENSHOT_MS in all. An action runs inside a cap
// (withinAction): ACTION_CAP_MS when the caller named no budget, the caller's budget and CALLER_CAP_MARGIN_MS
// otherwise, so that it ends with its own sentence before the cell's 30 s. Every Deadline made inside an action ends
// by the cap at the latest (its `ms` stays the budget its sentences name), every backend request in it is bounded by
// the cap and none is sent past it, and the action itself is answered by the cap whatever it is still waiting on.
import {AsyncLocalStorage} from 'node:async_hooks';
import {BrowserServiceError, DEADLINE_EXCEEDED} from './errors.mjs';

export {DEADLINE_EXCEEDED};

export const DEFAULT_ACTION_MS = 3000, MAX_ACTION_MS = 120000, PRESS_SEQUENTIALLY_MS = 5000, DOWNLOAD_MS = 120000,
  CHOOSER_DEFAULT_MS = 3000, CHOOSER_MAX_MS = 120000, DIALOG_MS = 60000, LOAD_MS = 10000;
export const READY_MS = 20000, LATE_ANSWER_MS = 10000, CLICK_EVENTS_MS = 15000, SCREENSHOT_MS = 20000, ACTION_CAP_MS = 25000,
  CALLER_CAP_MARGIN_MS = 22000;
// How long past its cap an action is still let settle with its own sentence (a command abandoned at the cap rejects
// on its own timer); a tidy-up after a failure (a drag's release, a screencast's stop) gets CLEANUP_MS of its own.
export const ACTION_SETTLE_MS = 250, CLEANUP_MS = 1000;
export const clamp = (requested, max = MAX_ACTION_MS) => Math.min(Math.max(0, requested ?? DEFAULT_ACTION_MS), max);

const actions = new AsyncLocalStorage();      // the running action: {cap: Deadline, lateAnswers, ready?: Deadline}

const exceeded = () => new BrowserServiceError('timeout', DEADLINE_EXCEEDED);

// The longest delay a timer takes: Node fires a longer one at once (a caller's timeout_ms of 2^31 - 1 and the cap's
// margin past it, #623). A call's timeout never exceeds it (the host arms it as a timer), and `after` waits longer
// delays out in steps.
const MAX_TIMER_MS = 2 ** 31 - 1;

// Calls `fn` once `ms` have passed, however many; -> a function that disarms it.
function after(ms, fn) {
  const at = Date.now() + ms;
  let timer;
  const arm = () => {
    const left = at - Date.now();
    timer = left > MAX_TIMER_MS ? setTimeout(arm, MAX_TIMER_MS) : setTimeout(fn, Math.max(0, left));
  };
  arm();
  return () => clearTimeout(timer);
}

export class Deadline {
  #spent = false;

  // `ms` from now, kept as the budget (the vendor's timeoutMs, which its "Timed out after <ms>ms" sentences name); `at`
  // is the epoch millisecond it ends (the vendor's deadlineMs), never past the running action's cap. `lateAnswerMs` is
  // how long a locator command sent on it is still waited for once it is spent (LATE_ANSWER_MS when undefined; a
  // release or a cleanup gives 0).
  constructor(ms, {lateAnswerMs} = {}) {
    if (typeof ms !== 'number' || Number.isNaN(ms)) throw new TypeError('Deadline needs a number of milliseconds');
    this.ms = Math.max(0, ms);
    this.at = Math.min(Date.now() + this.ms, actions.getStore()?.cap.at ?? Infinity);
    if (lateAnswerMs !== undefined) this.lateAnswerMs = lateAnswerMs;
  }

  remaining() { return this.#spent ? 0 : Math.max(0, this.at - Date.now()); }

  expired() { return this.#spent || Date.now() >= this.at; }

  // A sub-budget of at most `maxMs`, never outliving this one.
  child(maxMs) { return new Deadline(Math.min(this.remaining(), maxMs), {lateAnswerMs: this.lateAnswerMs}); }

  // Throws the deadline error once the budget is spent (kt).
  check() { if (this.expired()) throw exceeded(); }

  // The timeout to give one CDP call: what is left, or the caller's smaller bound, never below 1 ms; throws once spent (af).
  timeoutMs(requested) {
    this.check();
    const left = this.at - Date.now();
    return Math.max(1, Math.min(requested ?? left, left, MAX_TIMER_MS));
  }

  // Calls `onSpent` when the budget runs out, the deadline spent from then on whatever the clock reads; -> a function
  // that disarms it.
  whenSpent(onSpent) {
    return after(this.remaining(), () => {
      this.#spent = true;
      onSpent();
    });
  }

  // Spends the budget now, whatever the clock reads (an action answered by its cap's own timer, withinAction).
  spend() { this.#spent = true; }

  // Settles as `work` does, or rejects with the deadline error when the budget runs out first; a loser's later
  // rejection is absorbed (lf).
  async race(work) {
    if (this.expired()) {
      Promise.resolve(work).catch(() => {});
      throw exceeded();
    }
    let disarm;
    const bound = new Promise((resolve, reject) => { disarm = this.whenSpent(() => reject(exceeded())); });
    try {
      return await Promise.race([work, bound]);
    } finally {
      disarm();
    }
  }
}

// The cap of an action whose command is `params`: the caller's budget (`timeout_ms`) and CALLER_CAP_MARGIN_MS when it
// named one, else ACTION_CAP_MS.
export const actionCapMs = params => (typeof params?.timeout_ms === 'number' && params.timeout_ms >= 0
  ? params.timeout_ms + CALLER_CAP_MARGIN_MS : ACTION_CAP_MS);

// Runs `work()` as one action capped at `ms` from now: its Deadlines end by then, nothing is sent past it, and the
// action is answered `settleMs` after it at the latest, with the deadline sentence, whatever `work()` still waits on
// (work going on after that sends nothing more). `lateAnswers: false` gives a locator command already sent no
// extra wait (a diagnostic whose bound is hard).
export async function withinAction(ms, work, {lateAnswers = true, settleMs = ACTION_SETTLE_MS} = {}) {
  const cap = new Deadline(ms);
  let disarm;
  // Answered by this timer, the action is over: the cap is spent with it, so the work still going sends nothing more.
  const bound = new Promise((resolve, reject) => { disarm = after(cap.remaining() + settleMs, () => { cap.spend(); reject(exceeded()); }); });
  const running = actions.run({cap, lateAnswers}, work);
  running.catch(() => {});
  try {
    return await Promise.race([running, bound]);
  } finally {
    disarm();
  }
}

// The running action's cap, or undefined outside an action.
export const currentAction = () => actions.getStore()?.cap;

// Whether a locator command already sent may be waited for past its budget (false in a hard-bounded diagnostic).
export const lateAnswersAllowed = () => actions.getStore()?.lateAnswers ?? true;

// The readying budget of the running action, one for all of its readying (made at its first use); outside an action a
// fresh READY_MS. It gives a locator command no late answer.
export function readyingDeadline() {
  const store = actions.getStore();
  if (store == null) return new Deadline(READY_MS, {lateAnswerMs: 0});
  store.ready ??= new Deadline(READY_MS, {lateAnswerMs: 0});
  return store.ready;
}

// Runs `work()` outside any action: a tidy-up the action's cap must not stop (a screencast left running).
export const outsideAction = work => actions.exit(work);

// What the running action has left, as a Deadline: its cap, or ACTION_CAP_MS from now outside an action.
export const actionDeadline = () => currentAction() ?? new Deadline(ACTION_CAP_MS);
