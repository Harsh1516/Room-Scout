import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import { resolveSharedPin } from '../utils/mapLinkResolver.js';

const pin = { latitude: 12.345678, longitude: -45.678901 };
for (const [label, link] of [
  ['Google marker over camera', 'https://www.google.com/maps/place/Test/@12,3,15z/data=!3d12.345678!4d-45.678901'],
  ['Apple coordinate', 'https://maps.apple.com/place?coordinate=12.345678%2C-45.678901'],
  ['Apple legacy pin', 'https://maps.apple.com/?ll=12.345678,-45.678901&q=Pin'],
  ['directions destination', 'https://maps.google.com/?saddr=1,2&daddr=12.345678,-45.678901'],
  ['encoded query', 'https://www.google.com/maps/search/?api=1&query=12.345678%2C-45.678901'],
  ['Waze', 'https://www.waze.com/ul?ll=12.345678,-45.678901&navigate=yes'],
]) {
  test(label, async () => assert.deepEqual(await resolveSharedPin(link), pin));
}

function mockRedirect(t, location) {
  t.mock.method(dns, 'lookup', async () => [{ address: '192.0.2.1' }]);
  return t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 302, headers: { location } }));
}

test('Google short share stops at the search pin without downloading the map', async t => {
  const request = mockRedirect(t, 'https://www.google.com/maps/search/12.345678,+-45.678901/data=!18m1!1e1');
  assert.deepEqual(await resolveSharedPin('My pin https://maps.app.goo.gl/example'), pin);
  assert.equal(request.mock.callCount(), 1);
});

test('iPhone short share resolves an Apple place pin', async t => {
  mockRedirect(t, 'https://maps.apple.com/place?coordinate=12.345678,-45.678901&name=Example');
  assert.deepEqual(await resolveSharedPin('https://maps.apple/p/example'), pin);
});

test('do not follow third-party redirects', async t => {
  const request = mockRedirect(t, 'https://example.com/?q=1,2');
  await assert.rejects(resolveSharedPin('https://maps.app.goo.gl/example'));
  assert.equal(request.mock.callCount(), 1);
});

test('never treat map center or arbitrary coordinates in page scripts as a property', async t => {
  t.mock.method(dns, 'lookup', async () => [{ address: '192.0.2.1' }]);
  t.mock.method(globalThis, 'fetch', async () => new Response('<script>[null,null,12.5,3.5]</script>'));
  assert.equal(await resolveSharedPin('https://www.google.com/maps/@12.345,34.56,14z'), null);
});

test('validate bounds and preserve zero coordinates', async () => {
  assert.equal(await resolveSharedPin('93,179'), null);
  assert.deepEqual(await resolveSharedPin('0,0'), { latitude: 0, longitude: 0 });
});
