/* ATIEARNBD live app worker. HTML navigations are never cached.
 * Deployed site changes appear on next app navigation/reopen.
 */
const ATIEARNBD_SW_VERSION = "2026-11-30-pwa-1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  event.respondWith(fetch(new Request(request, { cache: "no-store" })));
});
