// The screenshot-cap gate's arithmetic (scripts/native-matrix/screenshot-cap-hosted.mjs, #657): the size a capture must
// come back at, a pixel read out of the BMP sips writes, the cell a colour names, and a click row's verdict.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bmpPixel, expectedSize, imagePoint, judgeClick, judgeSize, nativeSize, nearest, SETTINGS} from '../../scripts/native-matrix/screenshot-cap-hosted.mjs';

test('the expected size is the window\'s own within the limit, its fitted size over it, and its own with no limit', () => {
  const limit = name => SETTINGS.find(s => s.name === name).limit;
  const native = nativeSize({width: 1880, height: 1012}, 1);
  assert.deepEqual(native, {width: 1880, height: 1012});
  assert.deepEqual(expectedSize(native, limit('default')), native, 'a runner\'s full-screen window at 1x is within the default');
  assert.deepEqual(expectedSize(native, limit('off')), native);
  assert.deepEqual(expectedSize(native, limit('800')), {width: 800, height: 431});
  const standard = expectedSize(native, limit('standard'));
  assert.ok(Math.ceil(standard.width / 28) * Math.ceil(standard.height / 28) <= 1500 && standard.width < 1568, JSON.stringify(standard));
  assert.deepEqual(expectedSize(nativeSize({width: 1280, height: 820}, 2), limit('default')), {width: 2000, height: 1281}, 'the engine\'s unit test\'s window');
  assert.deepEqual(nativeSize({width: 300.3, height: 200.1}, 2), {width: 601, height: 401}, 'rounded up, as the engine');
  const s800 = SETTINGS.find(s => s.name === '800'), small = {width: 700, height: 500};
  assert.equal(judgeSize({setting: s800, image: small, native: small, expected: small}).result, 'FAIL', 'a lowered limit the window is within proves nothing');
  assert.equal(judgeSize({setting: SETTINGS[0], image: small, native: small, expected: small}).result, 'PASS');
  assert.equal(judgeSize({setting: s800, image: {width: 800, height: 431}, native, expected: {width: 800, height: 431}}).result, 'PASS');
  assert.equal(judgeSize({setting: s800, image: native, native, expected: {width: 800, height: 431}}).result, 'FAIL');
});

test('a BMP pixel is read bottom-up or top-down, 24 or 32 bits', () => {
  const bmp = (bits, height) => {
    const width = 3, stride = Math.ceil(bits * width / 32) * 4, rows = Math.abs(height);
    const b = Buffer.alloc(54 + stride * rows);
    b.write('BM', 0, 'latin1'); b.writeUInt32LE(54, 10); b.writeInt32LE(width, 18); b.writeInt32LE(height, 22); b.writeUInt16LE(bits, 28);
    // The pixel at image (2, 0), the top row, is pure red (stored BGR).
    const row = height > 0 ? rows - 1 : 0;
    b[54 + row * stride + 2 * (bits / 8) + 2] = 255;
    return b;
  };
  for (const [bits, height] of [[24, 2], [32, 2], [24, -2], [32, -2]]) {
    assert.deepEqual(bmpPixel(bmp(bits, height), 2, 0), [255, 0, 0], `${bits} ${height}`);
    assert.deepEqual(bmpPixel(bmp(bits, height), 0, 1), [0, 0, 0], `${bits} ${height}`);
  }
  assert.throws(() => bmpPixel(bmp(24, 2), 3, 0), /outside/);
});

test('a colour names the nearest cell, and a click row passes only when shown and reached are its cell', () => {
  const colours = [[230, 25, 75], [60, 180, 75], [0, 0, 128]];
  assert.equal(nearest([220, 40, 80], colours), 0);
  assert.equal(nearest([10, 10, 140], colours), 2);
  assert.deepEqual(imagePoint({frame: {x: 112, y: 140, width: 200, height: 100}}, {x: 100, y: 100, width: 1000, height: 500}, {width: 800, height: 400}),
    {x: 89, y: 72});
  assert.equal(judgeClick({cell: 3, shown: 3, reached: [3], answer: {ok: true}}).result, 'PASS');
  assert.equal(judgeClick({cell: 3, shown: 2, reached: [3]}).result, 'FAIL');
  assert.equal(judgeClick({cell: 3, shown: 3, reached: [4], answer: {ok: true}}).result, 'FAIL');
  assert.equal(judgeClick({cell: 3, shown: 3, reached: [], answer: {ok: false, errorName: 'clickUnconfirmed'}}).result, 'FAIL');
  assert.equal(judgeClick({cell: 3, shown: 3, reached: [3, 3], answer: {ok: true}}).result, 'FAIL');
});
