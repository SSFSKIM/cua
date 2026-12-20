// #721. These verbs must reach the native engine under their own names, never
// through an ordinary method whose field filter could erase the gesture.
export const isHeldInput = method => method === 'modified_click' || method === 'held_press_key';

// Keyboard.swift's modifierNames plus "option". Compare aliases by flag, not
// spelling. The native keyTable remains authoritative for ordinary key names.
const modifiers = new Map([
  ['shift', ['shift', 'Shift_L', 'Shift_R']],
  ['ctrl', ['ctrl', 'Control_L', 'Control_R']],
  ['alt', ['alt', 'option', 'Alt_L', 'Alt_R']],
  ['cmd', ['cmd', 'command', 'Command', 'meta', 'Meta_L', 'Meta_R', 'super', 'Super_L', 'Super_R']],
].flatMap(([flag, names]) => names.map(name => [name, flag])));

function checkKey(key, click) {
  if (typeof key !== 'string' || !key || key.length > 128) throw new Error('Expected a nonempty key combination');
  const flags = new Set();
  let ordinary;
  for (const name of key.split('+')) {
    const flag = modifiers.get(name);
    if (flag) {
      if (flags.has(flag)) throw new Error('A modifier may appear only once');
      flags.add(flag);
    } else if (click) {
      throw new Error('modifiedClick key takes only modifiers: cmd, shift, alt/option, ctrl');
    } else {
      if (ordinary || !/^[a-zA-Z0-9_]+$/.test(name) || name === 'Caps_Lock' || name === 'Shift_Lock') {
        throw new Error('holdKey takes one ordinary key with optional modifiers');
      }
      ordinary = name;
    }
  }
  if (!click && !ordinary) throw new Error('holdKey requires one non-modifier key');
  if (ordinary === 'Escape' && flags.has('cmd') && flags.has('alt')) throw new Error('Cannot hold the system force-quit chord');
}

// Check the raw argument list before discarding fields or trailing arguments,
// including on a fallback backend that would ignore the attempted overload.
export function checkGestureRequest(method, args) {
  if (isHeldInput(method) && (!Array.isArray(args) || args.length !== 1)) throw new Error(`${method} requires exactly one argument`);
  if ((method !== 'click' && method !== 'press_key') || !Array.isArray(args)) return;
  for (const input of args) {
    if (input == null) continue;
    if (Object.hasOwn(input, 'duration') || Object.hasOwn(input, 'duration_ms') || Object.hasOwn(input, 'durationMs') || (method === 'click' && Object.hasOwn(input, 'key'))) {
      throw new Error(method === 'click' ? 'Use modified_click for a modifier or a duration' : 'Use held_press_key for a duration');
    }
  }
}

// Check the policy's immutable, plain-data copy, not the caller's object. A
// misspelled field alongside a valid modifier must not quietly shorten a hold.
export function checkGesture(method, input, fields) {
  const has = key => Object.hasOwn(input, key);
  const click = method === 'modified_click';
  if (Object.getOwnPropertyNames(input).some(k => k !== 'app' && !(click && k === 'element_index') && !fields.includes(k))) {
    throw new Error(`Unexpected field for ${method}`);
  }
  if (!click || has('duration_ms')) {
    if (!Number.isInteger(input.duration_ms) || input.duration_ms < 1 || input.duration_ms > 30_000) {
      throw new Error('duration_ms must be an integer from 1 to 30000');
    }
  }
  if (!click || has('key')) checkKey(input.key, click);
  if (!click) return;
  if (!has('key') && !has('duration_ms')) throw new Error('modified_click requires key or duration_ms');
  if (has('click_count') && input.click_count !== 1) throw new Error('modified_click takes exactly one click');
  if (has('mouse_button') && !['left', 'right', 'middle', 'l', 'r', 'm', '0', '1', '2', 0, 1, 2].includes(input.mouse_button)) {
    throw new Error('Invalid mouse_button');
  }
  if (has('element_index') ? has('x') || has('y') || !Number.isSafeInteger(input.element_index)
    : !Number.isFinite(input.x) || !Number.isFinite(input.y)) {
    throw new Error('modified_click requires an element index or a point');
  }
}
