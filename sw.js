// CLC YA 輕量 Service Worker
const CACHE_NAME = 'clc-ya-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener('fetch', (event) => {
  // 正常直通網絡請求
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
