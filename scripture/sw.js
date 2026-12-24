// sw.js — lets the app open when the server cannot be reached.
//
// Network first: every file is asked of the server, and the copy kept here is used only when no answer comes. Files under this
// folder only; /api/ and other sites are never touched. live.js registers it.
'use strict';

const CACHE = 'stillwaters-files-v1';
const WAIT_MS = 5000;   // away from home the server's address may never answer at all, so silence counts as a failure
const DOWN_MS = 10000;  // after a failure the rest of the page comes from here too, without each file waiting its turn
let downUntil = 0;

const mine = (request) => request.method === 'GET' && request.url.startsWith(self.registration.scope);

async function fromServer(request) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const response = await fetch(request, { cache: 'no-cache', signal: stop.signal }); // no-cache: ask, even if the browser has its own copy
    if (response.status >= 500) throw new Error('server down'); // a proxy answering for a server that is not there
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function answer(event) {
  const cache = await caches.open(CACHE);
  const copy = async () => (await cache.match(event.request, { ignoreSearch: true })) || (event.request.mode === 'navigate' ? cache.match('index.html') : undefined); // the folder's own address is the same page
  if (Date.now() < downUntil) {
    const kept = await copy();
    if (kept) return kept;
  }
  try {
    const response = await fromServer(event.request);
    if (response.status === 200) event.waitUntil(cache.put(event.request, response.clone()).catch(() => {})); // no room: go without
    return response;
  } catch (error) {
    downUntil = Date.now() + DOWN_MS;
    const kept = await copy();
    if (kept) return kept;
    throw error;
  }
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => { if (mine(event.request)) event.respondWith(answer(event)); });
self.addEventListener('message', (event) => event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(event.data.keep.map((url) => cache.add(new Request(url, { cache: 'no-cache' })).catch(() => {}))))));
