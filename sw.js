self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
// Önbellek yok: site her zaman ağdan taze yüklenir, güncellemeler anında görünür.
self.addEventListener("fetch", () => {});
