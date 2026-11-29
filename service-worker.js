
const isPrivate = typeof PRIVATE_ACCESS !== "undefined" && PRIVATE_ACCESS;
const CACHE_NAME = isPrivate ? "sprachhero-cache-private-v1" : "sprachhero-cache-v22";
const APP_BASE_URL = new URL("./", self.registration.scope);

const FILES_TO_CACHE = [
  "",
  "index.html",
  "manifest.json",
  "app.js",
  "src/core/audio.js",
  "src/core/device-backup.js",
  "src/core/latin-audio.js",
  "src/core/navigation.js",
  "src/core/storage.js",
  "src/core/storage_words.js",
  "src/core/utils.js",
  "src/core/xp.js",
  "src/pages/badges.js",
  "src/pages/dashboard.js",
  "src/pages/learn.js",
  "src/pages/learningpath.js",
  "src/pages/quests.js",
  "src/pages/settings.js",
  "src/pages/start.js",
  "src/pages/trainer.js",
  "src/story/achievementMeta.js",
  "src/story/story.js",
  "src/story/storyData.js",
  "src/story/storyEditor.js",
  "src/story/storyEngine.js",
  "src/ui/sound.js",
  "src/ui/toast.js",
  "src/ui/xp-fly.js",
  "css/core/animations.css",
  "css/core/base.css",
  "css/core/components.css",
  "css/core/layout.css",
  "css/core/mobile.css",
  "css/core/spacing.css",
  "css/core/theme.css",
  "css/core/typography.css",
  "css/sections/badges.css",
  "css/sections/dashboard.css",
  "css/sections/learn.css",
  "css/sections/learningpath.css",
  "css/sections/nav.css",
  "css/sections/quests.css",
  "css/sections/settings.css",
  "css/sections/start.css",
  "css/sections/story.css",
  "css/sections/trainer.css",
  "assets/hero.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-256.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-1024.png",
  "assets/sfx/levelup.wav",
  "assets/sounds/achievement.wav",
  "assets/sounds/big_achievement.wav",
  "data/sprachhero_en.csv",
  "data/sprachhero_es.csv",
  "data/sprachhero_fr.csv",
  "data/sprachhero_it.csv",
  "data/sprachhero_la.csv",
  "data/sprachhero_pt.csv",
  "data/sprachhero_ru.csv",
  ...Array.from(
    { length: 10 },
    (_, i) => `src/story/magic/magic${i + 1}.png`
  ),
  ...Array.from(
    { length: 10 },
    (_, i) => `src/story/comic/comic${i + 1}.png`
  ),
  ...Array.from(
    { length: 10 },
    (_, i) => `src/story/school/school${i + 1}.png`
  ),
  ...Array.from(
    { length: 10 },
    (_, i) => `src/story/magic/magic2-${i + 1}.jpg`
  ),
  ...Array.from(
    { length: 10 },
    (_, i) => `src/story/comic/comic2-${i + 1}.jpg`
  ),
  ...Array.from(
    { length: 10 },
    (_, i) => `src/story/school/school2-${i + 1}.jpg`
  )
].map(path => new URL(path, APP_BASE_URL).href);

// Neue Version sofort aktivieren
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES_TO_CACHE))
  );

  self.skipWaiting();
});

// Alte Cache-Versionen löschen
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(
            key =>
              key.startsWith("sprachhero-cache") &&
              key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// Dateien aktuell laden; Cache nur als Rückfall verwenden
self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);

  if (
    requestUrl.origin !== APP_BASE_URL.origin ||
    !requestUrl.pathname.startsWith(APP_BASE_URL.pathname)
  ) {
    return;
  }

  if (isPrivate) {
    if (!requestUrl.pathname.startsWith("/__access/")) {
      event.respondWith(fetchPrivateAsset(request));
    }
    return;
  }

  const latinAudioPath = new URL("assets/audio/latin/", APP_BASE_URL).pathname;
  if (requestUrl.pathname.startsWith(latinAudioPath)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.status === 200) {
        try {
          await cache.put(request, response.clone());
        } catch (error) {
          console.warn("Latein-Audio konnte nicht offline gespeichert werden:", error);
        }
      }
      return response;
    })());
    return;
  }

  // Andere Dateien außerhalb der App nicht behandeln
  const isAppFile =
    request.mode === "navigate" ||
    /\.(html|js|css|json|csv)$/i.test(requestUrl.pathname);

  if (!isAppFile) {
    // Bilder und andere statische Dateien aus dem Cache,
    // wenn vorhanden; sonst aus dem Netzwerk laden.
    event.respondWith(
      caches.match(request).then(cached => {
        return cached || fetch(request);
      })
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        // HTTP-Cache umgehen, damit veröffentlichte
        // Änderungen möglichst sofort erkannt werden.
        const networkResponse = await fetch(
          new Request(request, { cache: "no-store" })
        );

        if (networkResponse.ok) {
          await cache.put(request, networkResponse.clone());
        }

        return networkResponse;
      } catch (error) {
        const cachedResponse = await caches.match(request);

        if (cachedResponse) {
          return cachedResponse;
        }

        return Response.error();
      }
    })()
  );
});


async function fetchPrivateAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  let response;
  try {
    response = await fetch(new Request(request, { cache: "no-store" }));
  } catch {
    return (await cache.match(request)) || Response.error();
  }

  if (response.status === 401) {
    await caches.delete(CACHE_NAME);
  } else if (response.status === 200 && response.headers.get("X-SprachHero-Private-Asset") === "1") {
    try {
      await cache.put(request, response.clone());
    } catch {
      // Das Netzwerk bleibt auch bei vollem Offline-Speicher nutzbar.
    }
  }
  return response;
}
