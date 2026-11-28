// Minimalni service worker za vozačku aplikaciju (instalacija na telefon).
// Ne kešira podatke — vaučeri se uvek proveravaju uživo na serveru.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
