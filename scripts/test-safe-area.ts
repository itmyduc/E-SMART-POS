import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applySafeAreaInsetsToRoot,
  normalizeSafeAreaInsets,
  parseNativeSafeAreaPayload,
} from '../src/utils/safeAreaBridge';

const root = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

// 1. HTML viewport-fit=cover + interactive-widget=resizes-content + splash safe padding
{
  const html = readText('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /interactive-widget=resizes-content/);
  assert.match(html, /#esmart-splash[\s\S]*env\(safe-area-inset-top/);
}

// 2. Unified CSS custom properties & zero duplicate body padding
{
  const css = readText('src/index.css');
  assert.match(css, /--safe-top:\s*max\(env\(safe-area-inset-top,\s*0px\),\s*var\(--android-safe-top,\s*0px\)\)/);
  assert.match(css, /--safe-right:\s*max\(env\(safe-area-inset-right,\s*0px\),\s*var\(--android-safe-right,\s*0px\)\)/);
  assert.match(css, /--safe-bottom:\s*max\(env\(safe-area-inset-bottom,\s*0px\),\s*var\(--android-safe-bottom,\s*0px\)\)/);
  assert.match(css, /--safe-left:\s*max\(env\(safe-area-inset-left,\s*0px\),\s*var\(--android-safe-left,\s*0px\)\)/);

  const bodyBlockMatch = css.match(/body\s*\{[\s\S]*?\}/);
  assert.ok(bodyBlockMatch, 'Expected body rule in src/index.css');
  assert.doesNotMatch(
    bodyBlockMatch[0],
    /padding-left\s*:\s*env\(safe-area-inset-left\)/,
    'body must not apply safe-area padding-left to avoid double padding'
  );
  assert.doesNotMatch(
    bodyBlockMatch[0],
    /padding-right\s*:\s*env\(safe-area-inset-right\)/,
    'body must not apply safe-area padding-right to avoid double padding'
  );

  assert.match(css, /\.esmart-header-safe\b/);
  assert.match(css, /\.esmart-banner-safe\b/);
  assert.match(css, /\.esmart-main-safe\b/);
  assert.match(css, /\.esmart-bottom-nav-safe\b/);
  assert.match(css, /html\.esmart-ime-open\s+\.esmart-bottom-nav-safe/);
}

// 3. App shell & popups use unified var(--safe-*) and avoid raw env() overlap
{
  const appTsx = readText('src/App.tsx');
  assert.match(appTsx, /esmart-header-safe/);
  assert.match(appTsx, /esmart-banner-safe/);
  assert.match(appTsx, /esmart-main-safe/);
  assert.match(appTsx, /esmart-bottom-nav-safe/);
  assert.match(appTsx, /md:top-\[calc\(5\.25rem\+var\(--safe-top\)\)\]/);
  assert.doesNotMatch(appTsx, /env\(safe-area-inset-/);

  const appPopup = readText('src/components/ui/AppPopup.tsx');
  assert.match(appPopup, /var\(--safe-top\)/);
  assert.match(appPopup, /var\(--safe-bottom\)/);
  assert.match(appPopup, /var\(--safe-left\)/);
  assert.match(appPopup, /var\(--safe-right\)/);
  assert.doesNotMatch(appPopup, /env\(safe-area-inset-/);

  const historyPanel = readText('src/components/HistoryPanel.tsx');
  assert.match(historyPanel, /bottom-\[calc\(4\.75rem\+var\(--safe-bottom\)\)\]/);
  assert.doesNotMatch(historyPanel, /env\(safe-area-inset-/);

  const imgPreview = readText('src/components/BackupImagePreviewModal.tsx');
  assert.match(imgPreview, /var\(--safe-top\)\+var\(--safe-bottom\)/);

  const mainTsx = readText('src/main.tsx');
  assert.match(mainTsx, /initSafeAreaBridge\(\)/);
}

// 4. Native Android Edge-to-Edge, displayCutout, and WindowInsetsCompat parity
{
  const javaApk = readText('android-apk/java/com/esmartpos/app/MainActivity.java');
  const javaGradle = readText('android/app/src/main/java/com/esmartpos/app/MainActivity.java');
  assert.equal(javaApk, javaGradle, 'MainActivity.java copies must be identical');

  assert.match(javaApk, /WindowCompat\.setDecorFitsSystemWindows\(window,\s*false\)/);
  assert.match(javaApk, /LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES/);
  assert.match(javaApk, /WindowInsetsCompat\.Type\.systemBars\(\)\s*\|\s*WindowInsetsCompat\.Type\.displayCutout\(\)/);
  assert.match(javaApk, /WindowInsetsCompat\.Type\.ime\(\)/);
  assert.match(javaApk, /public String getSafeAreaInsets\(\)/);
  assert.match(javaApk, /setAppearanceLightStatusBars\(true\)/);
  assert.match(javaApk, /setAppearanceLightNavigationBars\(true\)/);

  const stylesV28Apk = readText('android-apk/res/values-v28/styles.xml');
  const stylesV28Gradle = readText('android/app/src/main/res/values-v28/styles.xml');
  assert.equal(stylesV28Apk, stylesV28Gradle, 'values-v28/styles.xml copies must be identical');
  assert.match(stylesV28Apk, /windowLayoutInDisplayCutoutMode">shortEdges/);
  assert.match(stylesV28Apk, /statusBarColor">@android:color\/transparent/);
  assert.match(stylesV28Apk, /navigationBarColor">@android:color\/transparent/);
}

// 5. Runtime bridge behavior: portrait punch-hole, landscape cutout, 3-button nav, IME keyboard
{
  // Invalid/negative sanitization
  assert.deepEqual(normalizeSafeAreaInsets({ top: -10, right: NaN, bottom: 48, left: 0 }), {
    top: 0,
    right: 0,
    bottom: 48,
    left: 0,
    imeOpen: false,
  });

  // Portrait punch-hole + 3-button nav on Xiaomi HyperOS
  const hyperOsPortrait = parseNativeSafeAreaPayload(
    JSON.stringify({ top: 38.67, right: 0, bottom: 48, left: 0, imeOpen: false })
  );
  assert.deepEqual(hyperOsPortrait, {
    top: 38.67,
    right: 0,
    bottom: 48,
    left: 0,
    imeOpen: false,
  });

  // Landscape dual/single punch-hole cutout + gesture nav
  const landscape = parseNativeSafeAreaPayload(
    JSON.stringify({ top: 24, right: 34, bottom: 16, left: 38, imeOpen: false })
  );
  assert.deepEqual(landscape, {
    top: 24,
    right: 34,
    bottom: 16,
    left: 38,
    imeOpen: false,
  });

  // IME keyboard open forces bottom safe inset to 0 and adds esmart-ime-open class
  const imeActive = normalizeSafeAreaInsets({ top: 36, right: 0, bottom: 48, left: 0, imeOpen: true });
  assert.equal(imeActive.bottom, 0);
  assert.equal(imeActive.imeOpen, true);

  const props = new Map<string, string>();
  const classes = new Set<string>();
  const fakeRoot = {
    style: {
      setProperty: (k: string, v: string) => props.set(k, v),
    },
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
    },
  } as unknown as HTMLElement;

  applySafeAreaInsetsToRoot(imeActive, fakeRoot);
  assert.equal(props.get('--android-safe-top'), '36px');
  assert.equal(props.get('--android-safe-bottom'), '0px');
  assert.equal(classes.has('esmart-ime-open'), true);

  applySafeAreaInsetsToRoot(hyperOsPortrait!, fakeRoot);
  assert.equal(props.get('--android-safe-top'), '38.67px');
  assert.equal(props.get('--android-safe-bottom'), '48px');
  assert.equal(classes.has('esmart-ime-open'), false);
}

console.log('ALL SAFE AREA & NOTCH/PUNCH-HOLE TESTS PASSED');
