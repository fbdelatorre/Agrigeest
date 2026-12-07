let available = false;
const changed = 'agrigest-application-update';
export function applicationUpdateAvailable() { return available; }
export function subscribeApplicationUpdate(listener: () => void) {
  window.addEventListener(changed, listener);
  return () => window.removeEventListener(changed, listener);
}

export function setupApplicationUpdates() {
  if (import.meta.env.MODE === 'native' || !('serviceWorker' in navigator)) return;
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Never reload a form automatically. A full refresh is explicit, so local
    // drafts and unsent records are not discarded when a worker activates.
    if (controlled) { available = true; window.dispatchEvent(new Event(changed)); }
    controlled = true;
  });
  void navigator.serviceWorker.register('/service-worker.js', {scope:'/', updateViaCache:'none'})
    .then(registration => registration.update()).catch(() => { /* Cached app remains usable offline. */ });
}

export function refreshEntireApplication() {
  // Reload the document, rather than just refreshing the current React route.
  // The worker requests the latest shell online and preserves its offline cache.
  window.location.reload();
}
