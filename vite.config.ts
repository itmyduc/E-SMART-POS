import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function readBuildVersionMetadata() {
  let versionName = '2.5.21';
  let buildNumber = 32;
  let githubRepo: string | null =
    (
      process.env.VITE_GITHUB_REPOSITORY ||
      process.env.VITE_GITHUB_REPO ||
      process.env.GITHUB_REPOSITORY ||
      process.env.GITHUB_REPO ||
      ''
    ).trim() || null;

  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf-8')
    ) as { version?: string };
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      versionName = pkg.version.trim();
    }
  } catch {
    // Keep default versionName
  }

  try {
    const changelogTs = fs.readFileSync(
      path.resolve(rootDir, 'src/data/changelog.ts'),
      'utf-8'
    );
    const vnMatch = changelogTs.match(
      /CURRENT_APP_VERSION_NAME\s*=\s*['"]([^'"]+)['"]/
    );
    const vcMatch = changelogTs.match(/CURRENT_APP_BUILD_NUMBER\s*=\s*(\d+)/);
    if (vnMatch?.[1]) versionName = vnMatch[1].trim();
    if (vcMatch?.[1]) buildNumber = Number.parseInt(vcMatch[1], 10) || buildNumber;
  } catch {
    // Keep fallback metadata
  }

  if (!githubRepo) {
    try {
      const relInfo = JSON.parse(
        fs.readFileSync(path.resolve(rootDir, 'public/release-info.json'), 'utf-8')
      ) as { githubRepo?: unknown };
      if (typeof relInfo.githubRepo === 'string' && relInfo.githubRepo.trim()) {
        githubRepo = relInfo.githubRepo.trim();
      }
    } catch {
      // Ignore missing githubRepo
    }
  }

  const builtAt = new Date().toISOString();
  const buildId = `v${versionName}-b${buildNumber}-${builtAt.replace(/[-:.TZ]/g, '').slice(0, 14)}`;

  return {
    appName: 'E-SMART POS',
    versionName,
    buildNumber,
    buildId,
    builtAt,
    githubRepo,
  };
}

function esmartVersionManifestPlugin(
  buildInfo: ReturnType<typeof readBuildVersionMetadata>
): Plugin {
  const payload = JSON.stringify(buildInfo, null, 2) + '\n';
  return {
    name: 'esmart-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(payload);
      });
    },
    closeBundle(error?: Error) {
      if (error) return;
      const distDir = path.resolve(rootDir, 'dist');
      if (fs.existsSync(distDir)) {
        fs.writeFileSync(path.join(distDir, 'version.json'), payload, 'utf-8');
      }
    },
  };
}

export default defineConfig(() => {
  const buildInfo = readBuildVersionMetadata();

  return {
    define: {
      __ESMART_BUILD_INFO__: JSON.stringify(buildInfo),
    },
    plugins: [
      react(),
      tailwindcss(),
      esmartVersionManifestPlugin(buildInfo),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [],
        includeManifestIcons: false,
        manifest: {
          id: '/',
          name: 'E-SMART POS',
          short_name: 'E-SMART POS',
          description:
            'E-SMART POS — Ứng dụng tạo và in biên lai nhiệt khổ K57/K80 từ mã QR, ảnh chụp chuyến đi và JSON, hỗ trợ RawBT và Bluetooth trên Android.',
          lang: 'vi',
          theme_color: '#0A4D9E',
          background_color: '#0A4D9E',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          categories: ['business', 'finance', 'productivity'],
          icons: [
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2}'],
          globIgnores: [
            '**/downloads/**',
            '**/changelog.json',
            '**/release-info.json',
            '**/version.json',
          ],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [
            /^\/downloads\//,
            /^\/api\//,
            /\/(?:version|changelog|release-info)\.json$/,
          ],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/version\.json(?:\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/(changelog|release-info)\.json(?:\?.*)?$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'esmartpos-release-meta-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 6,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
