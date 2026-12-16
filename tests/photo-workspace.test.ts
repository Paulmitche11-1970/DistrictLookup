import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { photoRectangle, replacePreparedPhoto } from '../lib/photo-framing';
import { publicPhotoAddress, photoUrl, downloadPhoto } from '../lib/remote-photo';
import type { Content } from '../lib/model';
import dns from 'node:dns/promises';
import https from 'node:https';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

void test('Remote imports reject internal, reserved, mapped IPv4 and non-global IPv6 addresses', () => {
  for (const value of ['127.0.0.1','10.1.2.3','172.16.1.1','192.168.0.1','169.254.169.254','100.64.0.1','0.0.0.0','224.1.2.3','198.18.0.1','192.0.2.1','::1','::ffff:127.0.0.1','fc00::1','fe80::1','2001:db8::1','2002:7f00:1::','3fff::1'])
    assert.equal(publicPhotoAddress(value), false, value);
  for (const value of ['1.1.1.1','8.8.8.8','2606:4700:4700::1111','2001:4860:4860::8888'])
    assert.equal(publicPhotoAddress(value), true, value);
});
void test('Image URL input rejects alternate IP representations, credentials, private services and non-web protocols', () => {
  for (const url of ['http://2130706433/x','http://0x7f000001/x','http://127.1/x','http://[::ffff:127.0.0.1]/x','http://localhost/x','http://test.localhost/x','file:///etc/passwd','data:image/png;base64,abc','https://user:password@example.com/image','https://example.com:3000/image','not a url'])
    assert.throws(() => photoUrl(url), Error, url);
  assert.equal(photoUrl('https://example.com/photo.jpg?a=1').hostname, 'example.com');
});
void test('URL importer resolves but never connects to a private DNS destination', async () => {
  await assert.rejects(downloadPhoto('http://localhost./photo.jpg'), /publicly accessible/);
});
void test('Remote import pins the validated address and rejects a redirect into a private network', async () => {
  const resolve = mock.method(dns, 'lookup', (async () => [{ address: '8.8.8.8', family: 4 }]) as unknown as typeof dns.lookup);
  let connections = 0;
  const get = mock.method(https, 'get', ((url: URL, options: https.RequestOptions, callback: (response: IncomingMessage) => void) => {
    connections++;
    assert.equal(url.hostname, 'example.com');
    assert.equal(typeof options.lookup, 'function');
    assert.equal(options.family, 4);
    const request = new EventEmitter() as ClientRequest;
    request.destroy = () => { request.emit('close'); return request; };
    queueMicrotask(() => {
      const response = new PassThrough() as unknown as IncomingMessage;
      response.statusCode = 302;
      response.headers = { location: 'http://169.254.169.254/latest/meta-data' };
      callback(response); request.emit('close');
    });
    return request;
  }) as typeof https.get);
  try { await assert.rejects(downloadPhoto('https://example.com/photo'), /publicly accessible/); assert.equal(connections, 1); }
  finally { get.mock.restore(); resolve.mock.restore(); }
});
void test('Wide and tall source photos are cropped to the board ratio without stretching', async () => {
  const crop = { x: 0.5, y: 0.2, zoom: 1 };
  assert.deepEqual(photoRectangle(1200, 800, 0.8, crop), { left: 280, top: 0, width: 640, height: 800 });
  assert.deepEqual(photoRectangle(600, 1200, 0.8, crop), { left: 0, top: 90, width: 600, height: 750 });
  const image = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#14657a' } }).png().toBuffer();
  const output = await sharp(image).extract(photoRectangle(1200, 800, 0.8, crop)).webp().toBuffer();
  const size = await sharp(output).metadata();
  assert.equal(size.width! / size.height!, 0.8);
});
void test('Crop positioning and zoom match object-fit cover and stay inside source bounds', () => {
  assert.deepEqual(photoRectangle(1200, 800, 0.8, { x: 1, y: 1, zoom: 2 }), { left: 880, top: 400, width: 320, height: 400 });
  for (const ratio of [0.4, 0.8, 1, 4 / 3, 2.5]) for (const zoom of [1, 1.5, 3]) {
    const box = photoRectangle(401, 317, ratio, { x: 0.73, y: 0.24, zoom });
    assert.ok(box.left >= 0 && box.top >= 0 && box.left + box.width <= 401 && box.top + box.height <= 317);
    assert.ok(Math.abs(box.width / box.height - ratio) < 0.04);
  }
  for (const crop of [{ x: -1, y: 0, zoom: 1 }, { x: 0, y: Infinity, zoom: 1 }, { x: 0, y: 0, zoom: 4 }])
    assert.throws(() => photoRectangle(400, 500, 0.8, crop));
});
const fixture = () => JSON.parse(readFileSync('data/arpeeville/seed.json', 'utf8')) as Content;
void test('Photo-only update preserves biography edits, roster fields and other officials', () => {
  const content = fixture(); const before = structuredClone(content.officials[0]);
  content.officials[0].bio = 'A pending biography edit'; content.agency.intro = 'Pending copy';
  const raw = JSON.stringify(content);
  const updated = JSON.parse(replacePreparedPhoto(raw, before, '/api/photos/new')) as Content;
  assert.equal(updated.officials[0].photo, '/api/photos/new');
  assert.equal(updated.officials[0].bio, 'A pending biography edit');
  assert.deepEqual(updated.officials[0].photoCrop, { x: 0.5, y: 0.5, zoom: 1 });
  updated.officials[0].photo = before.photo;
  if (before.photoCrop) updated.officials[0].photoCrop = before.photoCrop;
  else delete updated.officials[0].photoCrop;
  assert.deepEqual(updated, content);
});
void test('Photo-only update preserves custom client photos, crops and successor identities', () => {
  for (const change of ['photo','name','district','crop','vacant']) {
    const content = fixture(); const before = structuredClone(content.officials[0]);
    if (change === 'photo') content.officials[0].photo = '/client-choice.webp';
    if (change === 'name') content.officials[0].name = 'New incoming person';
    if (change === 'district') content.officials[0].district = '99';
    if (change === 'crop') content.officials[0].photoCrop = { x: 0.8, y: 0.4, zoom: 2 };
    if (change === 'vacant') content.officials[0].vacant = true;
    const raw = JSON.stringify(content);
    assert.equal(replacePreparedPhoto(raw, before, '/new.webp'), raw, change);
  }
});
