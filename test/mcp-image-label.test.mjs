// #657: an image a js result carries that is larger than a model reads whole is followed by one text item with its size
// in pixels, the space coordinates are in, the factor to apply, and the setting for a model before Claude 4.7
// (src/mcp/image-size.mjs, applied by the proxy's correctImages on every result).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fittedSize, imageSize, labelLargeImages, oversizeLabel, SETTING} from '../src/mcp/image-size.mjs';
import {harness, initialized} from './fixtures/mcp-harness.mjs';

const u16be = n => [(n >> 8) & 0xff, n & 0xff];
const u32be = n => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const png = (w, h) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ...Buffer.from('IHDR'), ...u32be(w), ...u32be(h), 8, 2, 0, 0, 0, 0, 0, 0, 0]);
// SOI, an APP segment of `app` bytes (a JFIF header, or an EXIF block as large as a camera's), a DQT, then SOF0 or SOF2.
const jpeg = (w, h, {app = 16, sof = 0xc0} = {}) => Buffer.from([
  0xff, 0xd8,
  0xff, 0xe1, ...u16be(app), ...Buffer.alloc(app - 2, 0x41),
  0xff, 0xdb, ...u16be(67), ...Buffer.alloc(65, 1),
  0xff, sof, ...u16be(17), 8, ...u16be(h), ...u16be(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
  0xff, 0xda, 0, 12,
]);
const gif = (w, h) => Buffer.from([...Buffer.from('GIF89a'), w & 0xff, w >> 8, h & 0xff, h >> 8, 0, 0, 0]);
const webpX = (w, h) => {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'latin1'); b.write('WEBP', 8, 'latin1'); b.write('VP8X', 12, 'latin1');
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
};
const image = (bytes, mimeType = 'image/png') => ({type: 'image', mimeType, data: bytes.toString('base64')});

test('the size comes from the header of a PNG, JPEG, GIF or WebP', () => {
  assert.deepEqual(imageSize(png(2560, 1640)), {width: 2560, height: 1640});
  assert.deepEqual(imageSize(jpeg(3024, 1964)), {width: 3024, height: 1964});
  assert.deepEqual(imageSize(jpeg(1000, 3000, {sof: 0xc2})), {width: 1000, height: 3000}, 'progressive');
  assert.deepEqual(imageSize(jpeg(2846, 1558, {app: 65_000})), {width: 2846, height: 1558}, 'past a large EXIF block');
  assert.deepEqual(imageSize(gif(300, 200)), {width: 300, height: 200});
  assert.deepEqual(imageSize(webpX(4000, 3000)), {width: 4000, height: 3000});
  for (const bytes of [Buffer.from('not an image'), Buffer.alloc(0), png(1, 1).subarray(0, 20), jpeg(10, 10).subarray(0, 30)]) assert.equal(imageSize(bytes), null);
});

test('the shown size is what Claude Code and a Claude 4.7-or-later model take: 2000 px a side and 4,784 tokens', () => {
  assert.deepEqual(fittedSize(2560, 1640), {width: 2000, height: 1281}, 'Claude Code\'s own note for this size');
  assert.deepEqual(fittedSize(1000, 3000), {width: 667, height: 2000});
  assert.deepEqual(fittedSize(2000, 1281), {width: 2000, height: 1281});
  const square = fittedSize(2000, 2000);
  assert.ok(Math.ceil(square.width / 28) * Math.ceil(square.height / 28) <= 4784 && square.width < 2000, JSON.stringify(square));
});

test('an image a model reads whole gets no label; a larger one gets its size, the space and the factor', () => {
  for (const size of [{width: 2000, height: 1281}, {width: 1920, height: 1080}, {width: 1, height: 1}, {width: 2000, height: 1}]) assert.equal(oversizeLabel(size), null, JSON.stringify(size));
  const label = oversizeLabel({width: 2560, height: 1640});
  assert.match(label, /2560×1640 pixels/);
  assert.match(label, /click, scroll and drag coordinates are in those pixels/);
  assert.match(label, /shown it at about 2000×1281: multiply the coordinates you read off it by 1\.28\./);
  assert.match(label, /below 2000 px \(before Claude 4\.7\)/);
  assert.ok(label.includes(SETTING) && SETTING === '"screenshotLimit": "standard" in ~/.config/cua/engine.json', label);
  // Each axis its own factor where the fitted side rounds: 2009 × 1080 shows at 2000 × 1075.
  assert.match(oversizeLabel({width: 2009, height: 1080}), /multiply x by 1\.004 \(2009 ÷ 2000\) and y by 1\.005 \(1080 ÷ 1075\)/);
  // Within Claude Code's edge but over the API's token budget: labelled too.
  assert.match(oversizeLabel({width: 2000, height: 2000}), /2000×2000 pixels/);
});

test('the label follows its image; other items keep their places', () => {
  const big = image(png(2560, 1640)), small = image(jpeg(1200, 800), 'image/jpeg'), text = {type: 'text', text: 'state'};
  const out = labelLargeImages([text, big, small, image(Buffer.from('garbage'))]);
  assert.equal(out.length, 5);
  assert.deepEqual(out[0], text);
  assert.deepEqual(out[1], big);
  assert.equal(out[2].type, 'text');
  assert.match(out[2].text, /^\[cua\] The image above is 2560×1640 pixels/);
  assert.deepEqual(out[3], small);
  assert.equal(out[4].type, 'image');
  const plain = [text];
  assert.equal(labelLargeImages(plain), plain, 'no image: the same array');
});

test('the proxy labels a large image in a js result', async () => {
  const h = harness();
  await initialized(h);
  const call = h.client.call('js', {code: 'shot'});
  h.upstream.reply(await h.upstream.nextCall('js'), {content: [image(jpeg(2846, 1558), 'image/png'), image(png(800, 600))], isError: false});
  const {result} = await call.response;
  assert.deepEqual(result.content.map(c => c.type), ['image', 'text', 'image']);
  assert.equal(result.content[0].mimeType, 'image/jpeg', 'the MIME type corrected as before');
  assert.match(result.content[1].text, /2846×1558 pixels.*about 2000×1095: multiply the coordinates you read off it by 1\.423\./s);
});
