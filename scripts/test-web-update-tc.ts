import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

process.env.ESMART_SKIP_SERVER_LISTEN = '1';

import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../src/data/changelog';
import {
  compareChannelVersions,
  createWebUpdateController,
  getAutoCheckOnOpenSetting,
  parseAndValidateServerVersionPayload,
  setAutoCheckOnOpenSetting,
} from '../src/utils/webUpdateManager';
import { detectAppPlatform } from '../src/utils/platformDetection';

async function runTests() {
  const { app, resolveServerWebChannelVersion } = await import('../server');
  console.log('Running WebAPK & PWA Server Update Test Suite (TC1–TC10)...');

  // Verify server authoritative resolvers & live Express HTTP endpoints
  {
    const webapkMeta = resolveServerWebChannelVersion('webapk');
    const pwaMeta = resolveServerWebChannelVersion('pwa');
    assert.equal(webapkMeta.channel, 'webapk');
    assert.equal(pwaMeta.channel, 'pwa');
    assert.equal(webapkMeta.versionName, CURRENT_APP_VERSION_NAME);
    assert.equal(webapkMeta.buildNumber, CURRENT_APP_BUILD_NUMBER);
    assert.ok(Array.isArray(webapkMeta.releaseNotes));
    assert.ok(typeof pwaMeta.swVersion === 'string' && pwaMeta.swVersion.length > 0);

    // Verify independent env override works cleanly for split releases
    const splitWebapk = resolveServerWebChannelVersion('webapk', {
      env: {
        ...process.env,
        ESMART_WEBAPK_VERSION: '2.5.20',
        ESMART_WEBAPK_BUILD: '31',
        ESMART_WEBAPK_RELEASE_DATE: '2026-12-26',
        ESMART_WEBAPK_NOTES: 'Cập nhật WebAPK độc lập',
      },
    });
    const splitPwa = resolveServerWebChannelVersion('pwa', {
      env: {
        ...process.env,
        ESMART_PWA_VERSION: '2.5.19',
        ESMART_PWA_BUILD: '30',
      },
    });
    assert.equal(splitWebapk.versionName, '2.5.20');
    assert.equal(splitWebapk.buildNumber, 31);
    assert.equal(splitWebapk.releaseDate, '2026-12-26');
    assert.deepEqual(splitWebapk.releaseNotes, ['Cập nhật WebAPK độc lập']);
    assert.equal(splitPwa.versionName, '2.5.19');
    assert.equal(splitPwa.buildNumber, 30);

    // Live Express server HTTP verification
    const srv = http.createServer(app);
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
    const address = srv.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    try {
      const [r1, r2, r3] = await Promise.all([
        fetch(`${baseUrl}/api/web-update/webapk`),
        fetch(`${baseUrl}/api/web-update/pwa`),
        fetch(`${baseUrl}/api/web-update/status`),
      ]);
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 200);
      const j1 = (await r1.json()) as { channel: string; versionName: string };
      const j2 = (await r2.json()) as { channel: string; swVersion: string | null };
      const j3 = (await r3.json()) as { ok: boolean; webapk: unknown; pwa: unknown };
      assert.equal(j1.channel, 'webapk');
      assert.equal(j1.versionName, CURRENT_APP_VERSION_NAME);
      assert.equal(j2.channel, 'pwa');
      assert.ok(j2.swVersion);
      assert.equal(j3.ok, true);
      assert.ok(j3.webapk && j3.pwa);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    console.log('  [PASS] Server API endpoints (/api/web-update/webapk, /pwa, /status)');
  }

  const baseLocal = {
    webapk: {
      versionName: '2.5.19',
      buildNumber: 30,
      buildId: 'v2.5.19-b30',
      isStandaloneWebApk: true,
    },
    pwa: {
      versionName: '2.5.19',
      buildNumber: 30,
      buildId: 'v2.5.19-b30',
      swVersion: 'sw-2.5.19-b30',
      swRegistered: true,
    },
  };

  const makeMockJsonResponse = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  // TC1: WebAPK ở phiên bản mới nhất
  {
    const controller = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async (input) => {
        const url = String(input);
        const isWebApk = url.includes('/api/web-update/webapk');
        return makeMockJsonResponse({
          ok: true,
          channel: isWebApk ? 'webapk' : 'pwa',
          appName: 'E-SMART POS',
          versionName: '2.5.19',
          buildNumber: 30,
          buildId: 'v2.5.19-b30',
          releaseDate: '2026-12-25',
          releaseTitle: 'E-SMART POS v2.5.19',
          releaseNotes: ['Ổn định'],
          swVersion: isWebApk ? null : 'sw-2.5.19-b30',
          checkedAt: new Date().toISOString(),
        });
      },
    });
    const snap = await controller.checkUpdates();
    assert.equal(snap.webapk.status, 'up_to_date');
    assert.equal(snap.webapk.hasUpdate, false);
    console.log('  [PASS] TC1: WebAPK is on latest version');
  }

  // TC2: WebAPK có phiên bản mới
  {
    const controller = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async (input) => {
        const url = String(input);
        const isWebApk = url.includes('/api/web-update/webapk');
        return makeMockJsonResponse({
          ok: true,
          channel: isWebApk ? 'webapk' : 'pwa',
          appName: 'E-SMART POS',
          versionName: isWebApk ? '2.5.20' : '2.5.19',
          buildNumber: isWebApk ? 31 : 30,
          buildId: isWebApk ? 'v2.5.20-b31' : 'v2.5.19-b30',
          releaseDate: '2026-12-26',
          releaseTitle: 'Bản cập nhật WebAPK mới',
          releaseNotes: ['Tối ưu hiệu năng WebAPK', 'Sửa lỗi hiển thị'],
          swVersion: isWebApk ? null : 'sw-2.5.19-b30',
          checkedAt: new Date().toISOString(),
        });
      },
    });
    const snap = await controller.checkUpdates();
    assert.equal(snap.webapk.status, 'update_available');
    assert.equal(snap.webapk.hasUpdate, true);
    assert.equal(snap.webapk.releaseDate, '2026-12-26');
    assert.equal(snap.webapk.releaseNotes.length, 2);
    console.log('  [PASS] TC2: WebAPK has newer version + release notes');
  }

  // TC3: PWA ở phiên bản mới nhất
  {
    const controller = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      getSwWaitingState: () => false,
      fetchImpl: async (input) => {
        const url = String(input);
        const isWebApk = url.includes('/api/web-update/webapk');
        return makeMockJsonResponse({
          ok: true,
          channel: isWebApk ? 'webapk' : 'pwa',
          appName: 'E-SMART POS',
          versionName: '2.5.19',
          buildNumber: 30,
          buildId: 'v2.5.19-b30',
          releaseDate: '2026-12-25',
          releaseTitle: 'E-SMART POS v2.5.19',
          releaseNotes: [],
          swVersion: isWebApk ? null : 'sw-2.5.19-b30',
          checkedAt: new Date().toISOString(),
        });
      },
    });
    const snap = await controller.checkUpdates();
    assert.equal(snap.pwa.status, 'up_to_date');
    assert.equal(snap.pwa.hasUpdate, false);
    console.log('  [PASS] TC3: PWA is on latest version');
  }

  // TC4: PWA có phiên bản mới
  {
    const controller = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async (input) => {
        const url = String(input);
        const isWebApk = url.includes('/api/web-update/webapk');
        return makeMockJsonResponse({
          ok: true,
          channel: isWebApk ? 'webapk' : 'pwa',
          appName: 'E-SMART POS',
          versionName: isWebApk ? '2.5.19' : '2.6.0',
          buildNumber: isWebApk ? 30 : 32,
          buildId: isWebApk ? 'v2.5.19-b30' : 'v2.6.0-b32',
          releaseDate: '2026-12-27',
          releaseTitle: 'PWA Service Worker v2.6.0',
          releaseNotes: ['Tăng tốc bộ nhớ đệm PWA'],
          swVersion: isWebApk ? null : 'sw-2.6.0-b32-abc12345',
          checkedAt: new Date().toISOString(),
        });
      },
    });
    const snap = await controller.checkUpdates();
    assert.equal(snap.pwa.status, 'update_available');
    assert.equal(snap.pwa.hasUpdate, true);
    assert.equal(snap.pwa.server?.versionName, '2.6.0');
    console.log('  [PASS] TC4: PWA has newer version');
  }

  // TC5: WebAPK và PWA có phiên bản khác nhau
  {
    const controller = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => ({
        webapk: { versionName: '2.5.18', buildNumber: 29, buildId: 'v2.5.18-b29' },
        pwa: { versionName: '2.5.19', buildNumber: 30, buildId: 'v2.5.19-b30' },
      }),
      fetchImpl: async (input) => {
        const url = String(input);
        const isWebApk = url.includes('/api/web-update/webapk');
        return makeMockJsonResponse({
          ok: true,
          channel: isWebApk ? 'webapk' : 'pwa',
          appName: 'E-SMART POS',
          versionName: isWebApk ? '2.5.20' : '2.5.19',
          buildNumber: isWebApk ? 31 : 30,
          buildId: isWebApk ? 'v2.5.20-b31' : 'v2.5.19-b30',
          releaseDate: isWebApk ? '2026-12-26' : '2026-12-25',
          releaseTitle: isWebApk ? 'WebAPK 2.5.20' : 'PWA 2.5.19',
          releaseNotes: isWebApk ? ['WebAPK update'] : [],
          swVersion: isWebApk ? null : 'sw-2.5.19-b30',
          checkedAt: new Date().toISOString(),
        });
      },
    });
    const snap = await controller.checkUpdates();
    assert.equal(snap.webapk.status, 'update_available');
    assert.equal(snap.webapk.hasUpdate, true);
    assert.equal(snap.pwa.status, 'up_to_date');
    assert.equal(snap.pwa.hasUpdate, false);
    assert.equal(
      compareChannelVersions(
        { versionName: '2.5.20', buildNumber: 31, buildId: 'a' },
        { versionName: '2.5.19', buildNumber: 30, buildId: 'b' }
      ),
      1
    );
    console.log('  [PASS] TC5: Independent status when WebAPK and PWA differ');
  }

  // TC6: Máy chủ không phản hồi (network error / HTTP 503 / timeout)
  {
    const controllerHttp503 = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async () => new Response('Service Unavailable', { status: 503 }),
    });
    const snap503 = await controllerHttp503.checkUpdates();
    assert.equal(snap503.webapk.status, 'error');
    assert.equal(snap503.pwa.status, 'error');
    assert.equal(snap503.webapk.errorCode, 'HTTP_503');
    assert.equal(snap503.hasAnyUpdate, false);

    const controllerNetworkFail = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    const snapNet = await controllerNetworkFail.checkUpdates();
    assert.equal(snapNet.overallStatus, 'error');
    assert.equal(snapNet.webapk.errorCode, 'SERVER_UNREACHABLE');
    console.log('  [PASS] TC6: Server unresponsive / HTTP 503 handled gracefully');
  }

  // TC7: Mất kết nối mạng (Offline)
  {
    let fetchCalled = false;
    const controller = createWebUpdateController({
      getOnlineStatus: () => false,
      getLocalVersions: () => baseLocal,
      fetchImpl: async () => {
        fetchCalled = true;
        throw new Error('Should not fetch when offline');
      },
    });
    const snap = await controller.checkUpdates();
    assert.equal(fetchCalled, false);
    assert.equal(snap.isOffline, true);
    assert.equal(snap.webapk.status, 'offline');
    assert.equal(snap.pwa.status, 'offline');
    assert.equal(snap.overallStatus, 'offline');
    console.log('  [PASS] TC7: Offline device skips network and preserves stability');
  }

  // TC8: Dữ liệu JSON từ máy chủ không hợp lệ
  {
    const invalidObj = parseAndValidateServerVersionPayload({ foo: 'bar' }, 'webapk');
    assert.equal(invalidObj.ok, false);

    const mismatch = parseAndValidateServerVersionPayload(
      {
        ok: true,
        channel: 'pwa',
        versionName: '2.5.20',
        buildNumber: 31,
      },
      'webapk'
    );
    assert.equal(mismatch.ok, false);

    const controllerBadJson = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async () =>
        new Response('<html>not json</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    });
    const snapBad = await controllerBadJson.checkUpdates();
    assert.equal(snapBad.webapk.status, 'error');
    assert.equal(snapBad.webapk.errorCode, 'INVALID_SERVER_JSON');
    assert.equal(snapBad.pwa.errorCode, 'INVALID_SERVER_JSON');
    console.log('  [PASS] TC8: Invalid / corrupted server JSON rejected safely');
  }

  // TC9: Người dùng bấm kiểm tra cập nhật liên tục (concurrency & abort safety)
  {
    let callCount = 0;
    let abortedSignals = 0;
    const controller = createWebUpdateController({
      getOnlineStatus: () => true,
      getLocalVersions: () => baseLocal,
      fetchImpl: async (input, init) => {
        const myCall = ++callCount;
        const url = String(input);
        const isWebApk = url.includes('/api/web-update/webapk');
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, myCall <= 4 ? 40 : 15);
          init?.signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              abortedSignals += 1;
              const abortErr = new Error('Aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            },
            { once: true }
          );
        });
        return makeMockJsonResponse({
          ok: true,
          channel: isWebApk ? 'webapk' : 'pwa',
          appName: 'E-SMART POS',
          versionName: '2.5.19',
          buildNumber: 30,
          buildId: 'v2.5.19-b30',
          releaseDate: '2026-12-25',
          releaseTitle: 'Latest',
          releaseNotes: [],
          swVersion: isWebApk ? null : 'sw-2.5.19-b30',
          checkedAt: new Date().toISOString(),
        });
      },
    });

    const results = await Promise.all([
      controller.checkUpdates(),
      controller.checkUpdates(),
      controller.checkUpdates(),
      controller.checkUpdates(),
      controller.checkUpdates(),
    ]);
    const finalSnap = controller.getSnapshot();
    assert.equal(results.length, 5);
    assert.equal(finalSnap.isChecking, false);
    assert.equal(finalSnap.webapk.status, 'up_to_date');
    assert.equal(finalSnap.pwa.status, 'up_to_date');
    assert.ok(abortedSignals >= 4, `Expected prior checks to abort cleanly (got ${abortedSignals})`);
    console.log(`  [PASS] TC9: 5 rapid consecutive checks handled cleanly (${abortedSignals} aborted)`);
  }

  // TC10: UI Compactness, Tab Rename & Small-Screen Responsive Verification
  {
    const devPanel = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DeveloperAboutPanel.tsx'),
      'utf-8'
    );
    const apkPanel = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ApkSetupPanel.tsx'),
      'utf-8'
    );
    const webCard = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/WebAppUpdateCard.tsx'),
      'utf-8'
    );

    const updaterSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/webApkUpdater.ts'),
      'utf-8'
    );

    assert.ok(devPanel.includes('<span className="truncate">Cài đặt</span>'));
    assert.ok(!devPanel.includes('<span className="truncate">Cài APK</span>'));
    assert.ok(apkPanel.includes('Cài đặt'));
    assert.ok(apkPanel.includes('{!isAndroidApk && <WebAppUpdateCard />}'));
    assert.ok(webCard.includes('Cập nhật ứng dụng WebAPK và PWA'));
    assert.ok(webCard.includes('if (platform.isAndroidApk || updater.isNativeApk)'));
    assert.ok(updaterSrc.includes('if (state.isNativeApk) {\n    return state;'));
    assert.ok(webCard.includes('title="WebAPK"'));
    assert.ok(webCard.includes('title="PWA"'));
    assert.ok(webCard.includes('AppWindow'));
    assert.ok(webCard.includes('Layers'));
    assert.ok(webCard.includes('Kiểm tra cập nhật'));
    assert.ok(webCard.includes('Tự động kiểm tra khi mở ứng dụng'));
    assert.ok(webCard.includes('min-w-0'));
    assert.ok(webCard.includes('truncate'));
    assert.equal(getAutoCheckOnOpenSetting(), true);
    setAutoCheckOnOpenSetting(false);
    console.log('  [PASS] TC10: UI rename, compact mobile layout & WebAppUpdateCard verified');
  }

  // TC11: Multi-signal platform detection (Web vs PWA vs Android APK, never User-Agent alone)
  {
    const desktopWeb = detectAppPlatform({
      hasAndroidPosBridge: false,
      capacitorIsNative: false,
      capacitorPlatform: null,
      protocol: 'https:',
      hostname: 'esmartpos.example.com',
      port: '',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      isStandaloneDisplayMode: false,
      navigatorStandalone: false,
    });
    assert.equal(desktopWeb.platform, 'web');
    assert.equal(desktopWeb.isAndroidApk, false);
    assert.equal(desktopWeb.isWebOrPwa, true);

    const androidChromePwa = detectAppPlatform({
      hasAndroidPosBridge: false,
      capacitorIsNative: false,
      capacitorPlatform: null,
      protocol: 'https:',
      hostname: 'ais-pre-jq4rscus4vrhex4cviqrec-201556448274.asia-southeast1.run.app',
      port: '',
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
      isStandaloneDisplayMode: true,
      navigatorStandalone: false,
    });
    assert.equal(androidChromePwa.platform, 'pwa_standalone');
    assert.equal(androidChromePwa.isAndroidApk, false);
    assert.equal(androidChromePwa.isPwaStandalone, true);
    assert.equal(androidChromePwa.isWebOrPwa, true);

    const androidApkByBridge = detectAppPlatform({
      hasAndroidPosBridge: true,
      capacitorIsNative: false,
      capacitorPlatform: null,
      protocol: 'https:',
      hostname: 'localhost',
      port: '',
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    });
    assert.equal(androidApkByBridge.platform, 'android_apk');
    assert.equal(androidApkByBridge.isAndroidApk, true);
    assert.equal(androidApkByBridge.isWebOrPwa, false);

    const androidApkByCapacitor = detectAppPlatform({
      hasAndroidPosBridge: false,
      capacitorIsNative: true,
      capacitorPlatform: 'android',
      protocol: 'capacitor:',
      hostname: 'localhost',
      port: '',
      userAgent: '',
    });
    assert.equal(androidApkByCapacitor.platform, 'android_apk');
    assert.equal(androidApkByCapacitor.isAndroidApk, true);

    const devLocalhostWeb = detectAppPlatform({
      hasAndroidPosBridge: false,
      capacitorIsNative: false,
      capacitorPlatform: null,
      protocol: 'http:',
      hostname: 'localhost',
      port: '3000',
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    });
    assert.equal(devLocalhostWeb.platform, 'web');
    assert.equal(devLocalhostWeb.isAndroidApk, false);

    console.log('  [PASS] TC11: Multi-signal platform detection (Web / PWA / Android APK) verified');
  }

  console.log('ALL 11 TEST CASES PASSED!');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
