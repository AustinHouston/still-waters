// sw.js — opens the app at once, with or without the server.
//
// server/app.py puts a line above this file when it is asked for it: self.RELEASE = { version, files: { name: its sha-256 } }. So this
// file changes whenever any of the app's files does, and the browser then installs the new version beside the one in use. A version is
// kept only once every file of it has arrived whole, and a page is served from one version only: old and new never mix. live.js says
// when the new one may take over. Where no such line is added (a plain web host) nothing is kept, and everything comes from the network.
// /api/ and other sites are never touched.
'use strict';

const RELEASE = self.RELEASE;
const WAIT_MS = 60000; // a server gone silent half way: give up, and look again next time
const PREFIX = 'stillwaters-files-';
const CACHE = RELEASE && PREFIX + RELEASE.version;
const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

async function fetchAll() {
  if (!RELEASE) return;
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(Object.keys(RELEASE.files).map(async (name) => {
      const response = await fetch(new Request(name, { cache: 'no-cache', signal: AbortSignal.timeout(WAIT_MS) })); // no-cache: ask, even if the browser has its own copy
      const body = await response.arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', body)) !== RELEASE.files[name]) throw new Error(name + ' is not the one listed'); // the files were being replaced just now: the next look finds them all
      await cache.put(name, new Response(body, { headers: response.headers }));
    }));
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
}

async function takeOver() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function answer(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request.url === self.registration.scope ? 'index.html' : request, { ignoreSearch: true })) || fetch(request); // the folder's own address is the same page
}

self.addEventListener('install', (event) => event.waitUntil(fetchAll()));
self.addEventListener('activate', (event) => event.waitUntil(takeOver()));
self.addEventListener('message', () => self.skipWaiting());
self.addEventListener('fetch', (event) => {
  const address = event.request.url.split(/[?#]/)[0];
  if (RELEASE && event.request.method === 'GET' && address.startsWith(self.registration.scope)) event.respondWith(answer(address === self.registration.scope ? new Request(address) : event.request));
});
