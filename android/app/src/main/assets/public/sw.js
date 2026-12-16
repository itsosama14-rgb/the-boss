/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c5e450220f2ab35c9aa2947a4a74ebc6"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ad251cd4be1e5c4726c0a2db3e569f74"
  }, {
    "url": "pwa-192x192.png",
    "revision": "45f350918bc5c12d27d298fe9bbf2588"
  }, {
    "url": "index.html",
    "revision": "6b9adc23e576b3755ca41b3f4ef5c60d"
  }, {
    "url": "icon.svg",
    "revision": "39f8f380c870b337c7086168eefd9d65"
  }, {
    "url": "favicon.png",
    "revision": "d4005c9e38e3063d826db83cdd2af718"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "2c9c8efe07bbe879144c08a7ca29db43"
  }, {
    "url": "assets/manager-emblem.png",
    "revision": null
  }, {
    "url": "assets/index-BlZ7xRLF.js",
    "revision": null
  }, {
    "url": "assets/index-BRZ3W2yQ.css",
    "revision": null
  }, {
    "url": "assets/aistudio/file_00000000d1488210ab56eb208225c9af_c3f85668.png",
    "revision": null
  }, {
    "url": "assets/aistudio/file_0000000018a08210b5d6fb6f4b43d490_87097bbb.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_____-__-__-__-__-__-____com.android.chrome_717f7ca2.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_____-__-__-__-__-__-____com.android.chrome_4535b4df.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "2c9c8efe07bbe879144c08a7ca29db43"
  }, {
    "url": "favicon.png",
    "revision": "d4005c9e38e3063d826db83cdd2af718"
  }, {
    "url": "pwa-192x192.png",
    "revision": "45f350918bc5c12d27d298fe9bbf2588"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ad251cd4be1e5c4726c0a2db3e569f74"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c5e450220f2ab35c9aa2947a4a74ebc6"
  }, {
    "url": "assets/manager-emblem.png",
    "revision": "823d472442979e01e6eef8c76bc16175"
  }, {
    "url": "manifest.webmanifest",
    "revision": "1bfb4cdacb2aed8f4c133550739f9ab7"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
