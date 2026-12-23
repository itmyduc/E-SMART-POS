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
define(['./workbox-8d0d8005'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "xanhsm-receipt-logo-mono.png",
    "revision": "4d2dce4adbe39c98cc588d91818450c0"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "517cd18a052603efb2c92ebdb92552b2"
  }, {
    "url": "pwa-512x512.png",
    "revision": "c00fbd15ca70f50452eb6cdc2c0de663"
  }, {
    "url": "pwa-192x192.png",
    "revision": "3d0a3d39b38cb0ea9a4a61b31ec69211"
  }, {
    "url": "index.html",
    "revision": "2baf888869bf0814eba38ed7b95f10e0"
  }, {
    "url": "icon.svg",
    "revision": "aabb6a40f7555a930748f317f91c7d0c"
  }, {
    "url": "icon-monochrome.svg",
    "revision": "3646a01a582584a1c43156d5f6817632"
  }, {
    "url": "favicon-32x32.png",
    "revision": "a6dc48c83a30e7170c8f30d39e66f619"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "cd257f7a797c2e9c38ebe932b162ca50"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-Dxqmte95.css",
    "revision": null
  }, {
    "url": "assets/index-DO4PdPzE.js",
    "revision": null
  }, {
    "url": "assets/aistudio/Xanh_SM_logo.svg_93f10231.webp",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "cd257f7a797c2e9c38ebe932b162ca50"
  }, {
    "url": "favicon-32x32.png",
    "revision": "a6dc48c83a30e7170c8f30d39e66f619"
  }, {
    "url": "icon-monochrome.svg",
    "revision": "3646a01a582584a1c43156d5f6817632"
  }, {
    "url": "icon.svg",
    "revision": "aabb6a40f7555a930748f317f91c7d0c"
  }, {
    "url": "pwa-192x192.png",
    "revision": "3d0a3d39b38cb0ea9a4a61b31ec69211"
  }, {
    "url": "pwa-512x512.png",
    "revision": "c00fbd15ca70f50452eb6cdc2c0de663"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "517cd18a052603efb2c92ebdb92552b2"
  }, {
    "url": "xanhsm-receipt-logo-mono.png",
    "revision": "4d2dce4adbe39c98cc588d91818450c0"
  }, {
    "url": "assets/aistudio/Xanh_SM_logo.svg_93f10231.webp",
    "revision": "84f7fb35ab2e14b934707fa3f999681d"
  }, {
    "url": "manifest.webmanifest",
    "revision": "4e4999e0ad50065bc71a87c5f7f6f700"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/downloads\//, /^\/api\//]
  }));
  workbox.registerRoute(/\/(changelog|release-info)\.json(?:\?.*)?$/i, new workbox.NetworkFirst({
    "cacheName": "esmartpos-release-meta-cache",
    "networkTimeoutSeconds": 4,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 6,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [200]
    })]
  }), 'GET');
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
