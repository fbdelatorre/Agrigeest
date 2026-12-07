import {clientsClaim} from 'workbox-core';
import {precacheAndRoute,cleanupOutdatedCaches,matchPrecache} from 'workbox-precaching';
import {registerRoute,NavigationRoute} from 'workbox-routing';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Register navigation BEFORE the precache route: / and /index.html must also
// request the current release on F5, rather than an old shell for that URL.
registerRoute(new NavigationRoute(async ({request}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(new Request(request, {cache: 'no-store'}), {signal: controller.signal});
    if (response.ok) return response;
  } catch { /* No internet: open the complete, installed application release. */ }
  finally { clearTimeout(timeout); }
  return await matchPrecache('/index.html') ?? Response.error();
}));

// Only application assets are cached here. Auth, API responses, IndexedDB,
// localStorage and the queue of unsent field records are never cleared.
precacheAndRoute(self.__WB_MANIFEST);
