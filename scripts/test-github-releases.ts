process.env.ESMART_SKIP_SERVER_LISTEN = '1';

import assert from 'node:assert/strict';

const serverMod = await import('../server.ts');
const {
  resolveConfiguredGithubRepo,
  normalizeGithubRepoSlug,
  fetchGithubReleasesPayload,
  checkGithubConnectionStatus,
  resetServerGithubCachesForTest,
} = serverMod;

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

function makeReleasesFixture(version = 'v2.5.6', apkName = 'e-smart-pos-release.apk') {
  return [
    {
      id: 101,
      tag_name: version,
      name: `E-SMART POS ${version} (Build 17)`,
      body: 'Release notes for Build 17',
      draft: false,
      prerelease: false,
      published_at: '2026-12-24T17:40:00Z',
      assets: [
        {
          id: 9991,
          name: apkName,
          size: 4_500_000,
          content_type: 'application/vnd.android.package-archive',
          updated_at: '2026-12-24T17:41:00Z',
          browser_download_url: `https://github.com/test-owner/test-repo/releases/download/${version}/${apkName}`,
        },
      ],
    },
  ];
}

async function runTests() {
  console.log('1) Testing repository slug & env resolution...');
  assert.equal(normalizeGithubRepoSlug('owner/repo'), 'owner/repo');
  assert.equal(normalizeGithubRepoSlug('https://github.com/owner/repo.git'), 'owner/repo');
  assert.equal(normalizeGithubRepoSlug('only-repo-name'), null);

  assert.equal(
    resolveConfiguredGithubRepo({ GITHUB_REPOSITORY: 'org-a/app-a' }).repo,
    'org-a/app-a'
  );
  assert.equal(
    resolveConfiguredGithubRepo({ GITHUB_REPO: 'org-b/app-b' }).repo,
    'org-b/app-b'
  );
  assert.equal(
    resolveConfiguredGithubRepo({ GITHUB_OWNER: 'org-c', GITHUB_REPO: 'app-c' }).repo,
    'org-c/app-c'
  );
  assert.equal(
    resolveConfiguredGithubRepo({ VITE_GITHUB_REPO: 'org-d/app-d' }).repo,
    'org-d/app-d'
  );

  // Invalid format detection
  resetServerGithubCachesForTest();
  const badFormatRes = await fetchGithubReleasesPayload({
    env: { GITHUB_REPO: 'invalid-no-slash' },
  });
  assert.equal(badFormatRes.ok, false);
  if (!badFormatRes.ok) {
    assert.equal(badFormatRes.errorCode, 'INVALID_REPO_FORMAT');
    assert.equal(badFormatRes.httpStatus, 422);
  }

  console.log('2) Testing public repository sync + ETag 304 caching...');
  resetServerGithubCachesForTest();
  let seenIfNoneMatch: string | null = null;
  let releaseCalls = 0;
  const publicFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    if (url.endsWith('/repos/test-owner/test-repo')) {
      return jsonResponse({ private: false }, 200, {
        etag: '"etag-repo-1"',
        'x-ratelimit-limit': '60',
        'x-ratelimit-remaining': '59',
      });
    }
    if (url.includes('/releases?per_page=10')) {
      releaseCalls += 1;
      seenIfNoneMatch = headers.get('If-None-Match');
      if (releaseCalls >= 2 && seenIfNoneMatch === '"etag-rel-1"') {
        return new Response(null, {
          status: 304,
          headers: {
            'x-ratelimit-limit': '60',
            'x-ratelimit-remaining': '58',
          },
        });
      }
      return jsonResponse(makeReleasesFixture(), 200, {
        etag: '"etag-rel-1"',
        'x-ratelimit-limit': '60',
        'x-ratelimit-remaining': '58',
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const pub1 = await fetchGithubReleasesPayload({
    env: { GITHUB_REPO: 'test-owner/test-repo' },
    fetchImpl: publicFetch,
  });
  assert.equal(pub1.ok, true);
  if (pub1.ok) {
    assert.equal(pub1.payload.isPrivateRepo, false);
    assert.equal(pub1.payload.versionName, '2.5.6');
    assert.equal(pub1.payload.versionCode, 17);
    assert.equal(pub1.payload.apkAsset?.name, 'e-smart-pos-release.apk');
    assert.equal(pub1.payload.fromCache, false);
  }

  // Force refresh sends If-None-Match and handles 304 cleanly
  const pub2 = await fetchGithubReleasesPayload({
    force: true,
    env: { GITHUB_REPO: 'test-owner/test-repo' },
    fetchImpl: publicFetch,
  });
  assert.equal(pub2.ok, true);
  assert.equal(seenIfNoneMatch, '"etag-rel-1"');
  if (pub2.ok) {
    assert.equal(pub2.payload.fromCache, true);
    assert.equal(pub2.payload.tagName, 'v2.5.6');
  }

  console.log('3) Testing private repository auth + zero token leakage...');
  resetServerGithubCachesForTest();
  const fakeToken = 'github_pat_SUPER_SECRET_TEST_12345';
  let sawAuthHeader = '';
  const privateFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    sawAuthHeader = headers.get('Authorization') || '';
    if (url.endsWith('/rate_limit')) {
      return jsonResponse(
        { resources: { core: { limit: 5000, remaining: 4998, used: 2, reset: 1999999999 } } },
        200,
        { 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4998' }
      );
    }
    if (url.endsWith('/repos/priv-org/priv-app')) {
      return jsonResponse({ private: true }, 200, {
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4997',
      });
    }
    if (url.includes('/releases?per_page=10')) {
      return jsonResponse(makeReleasesFixture(), 200, {
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4996',
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  assert.equal(
    resolveConfiguredGithubRepo({ GITHUB_REPO: 'itmyduc/E-SMART-POS', GITHUB_REPOSITORY: 'org-a/app-a' }).source,
    'env:GITHUB_REPO'
  );

  const privStatus = await checkGithubConnectionStatus({
    force: true,
    env: {
      GITHUB_REPO: 'priv-org/priv-app',
      VITE_GITHUB_REPO: 'priv-org/priv-app',
      GITHUB_TOKEN: fakeToken,
    },
    fetchImpl: privateFetch,
  });
  assert.equal(sawAuthHeader, `Bearer ${fakeToken}`);
  assert.equal(privStatus.ok, true);
  assert.equal(privStatus.isPrivateRepo, true);
  assert.equal(privStatus.tokenConfigured, true);
  assert.equal(privStatus.tokenValid, true);
  assert.equal(privStatus.repositorySource, 'env:GITHUB_REPO');
  assert.equal(privStatus.envVars?.GITHUB_REPO.valid, true);
  assert.equal(privStatus.envVars?.VITE_GITHUB_REPO.valid, true);
  assert.equal(privStatus.envVars?.GITHUB_TOKEN.configured, true);
  assert.equal(JSON.stringify(privStatus).includes(fakeToken), false);

  const privRel = await fetchGithubReleasesPayload({
    force: true,
    env: { GITHUB_REPO: 'priv-org/priv-app', GITHUB_TOKEN: fakeToken },
    fetchImpl: privateFetch,
  });
  assert.equal(privRel.ok, true);
  if (privRel.ok) {
    assert.ok(
      privRel.payload.apkAsset?.directAssetUrl?.startsWith('/api/github/releases/download?assetId='),
      'Private repo should route APK downloads through authenticated backend proxy'
    );
    assert.equal(JSON.stringify(privRel).includes(fakeToken), false);
  }

  console.log('4) Testing 401, 403 (rate limit vs permission), 404, 429 exponential backoff, caching & fallback...');
  // 401 invalid token + token scrubbing
  resetServerGithubCachesForTest();
  const secretLeakAttempt = 'ghp_SECRET_SHOULD_NEVER_LEAK_999';
  const res401 = await fetchGithubReleasesPayload({
    env: { GITHUB_REPOSITORY: 'priv-org/priv-app', GITHUB_TOKEN: secretLeakAttempt },
    fetchImpl: async () =>
      jsonResponse({ message: `Bad credentials for ${secretLeakAttempt}` }, 401),
  });
  assert.equal(res401.ok, false);
  if (!res401.ok) {
    assert.equal(res401.httpStatus, 401);
    assert.equal(res401.errorCode, 'GITHUB_TOKEN_INVALID');
    assert.equal(res401.tokenConfigured, true);
    assert.ok(res401.error.includes('không hợp lệ'));
    assert.equal(JSON.stringify(res401).includes(secretLeakAttempt), false);
  }

  // 403 permission denied (non-zero remaining)
  resetServerGithubCachesForTest();
  const res403Perm = await fetchGithubReleasesPayload({
    env: { GITHUB_REPOSITORY: 'priv-org/priv-app', GITHUB_TOKEN: 'scoped_tok' },
    fetchImpl: async () =>
      jsonResponse({ message: 'Resource not accessible by personal access token' }, 403, {
        'x-ratelimit-remaining': '4990',
        'x-ratelimit-limit': '5000',
      }),
  });
  assert.equal(res403Perm.ok, false);
  if (!res403Perm.ok) {
    assert.equal(res403Perm.httpStatus, 403);
    assert.equal(res403Perm.errorCode, 'GITHUB_FORBIDDEN');
    assert.equal(res403Perm.tokenConfigured, true);
    assert.ok(res403Perm.guidance.includes('Contents: Read-only'));
  }

  // 403 rate limit exhausted without token -> automatic retry time + clear GITHUB_TOKEN setup guidance + fast fail
  resetServerGithubCachesForTest();
  let rl403Attempts = 0;
  const res403Rl = await fetchGithubReleasesPayload({
    env: { GITHUB_REPOSITORY: 'pub-org/pub-app' },
    fetchImpl: async () => {
      rl403Attempts += 1;
      return jsonResponse({ message: 'API rate limit exceeded' }, 403, {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-limit': '60',
        'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 900),
      });
    },
  });
  assert.equal(rl403Attempts, 1, 'Should fail fast when hourly quota is exhausted for >4s');
  assert.equal(res403Rl.ok, false);
  if (!res403Rl.ok) {
    assert.equal(res403Rl.errorCode, 'GITHUB_RATE_LIMITED');
    assert.equal(res403Rl.tokenConfigured, false);
    assert.ok((res403Rl.rateLimit.retryAfterSeconds ?? 0) > 800);
    assert.ok(res403Rl.error.includes('Thử lại lúc'));
    assert.ok(res403Rl.guidance.includes('GITHUB_TOKEN'));
  }

  // 404 repo not found
  resetServerGithubCachesForTest();
  const res404Repo = await fetchGithubReleasesPayload({
    env: { GITHUB_REPOSITORY: 'missing/repo' },
    fetchImpl: async () => jsonResponse({ message: 'Not Found' }, 404),
  });
  assert.equal(res404Repo.ok, false);
  if (!res404Repo.ok) {
    assert.equal(res404Repo.httpStatus, 404);
    assert.equal(res404Repo.errorCode, 'REPO_NOT_FOUND_OR_PRIVATE');
    assert.equal(res404Repo.error, 'Không tìm thấy Repository hoặc Release.');
  }

  // 429 exponential backoff retry (succeeds after 1 retry)
  resetServerGithubCachesForTest();
  let attempts429 = 0;
  const retryFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/repos/retry-org/retry-app')) {
      return jsonResponse({ private: false }, 200);
    }
    attempts429 += 1;
    if (attempts429 === 1) {
      return jsonResponse({ message: 'Too many requests' }, 429, {
        'retry-after': '1',
      });
    }
    return jsonResponse(makeReleasesFixture(), 200);
  };
  const resRetryOk = await fetchGithubReleasesPayload({
    env: { GITHUB_REPOSITORY: 'retry-org/retry-app' },
    fetchImpl: retryFetch,
    sleepImpl: async () => {},
  });
  assert.equal(resRetryOk.ok, true);
  assert.equal(attempts429, 2);

  // Non-force repeated call uses 5-min payload cache with zero API calls
  let cachedHitCount = 0;
  const cachedRes = await fetchGithubReleasesPayload({
    env: { GITHUB_REPOSITORY: 'retry-org/retry-app' },
    fetchImpl: async () => {
      cachedHitCount += 1;
      throw new Error('Should not hit GitHub when 5-min cache is fresh');
    },
  });
  assert.equal(cachedHitCount, 0);
  assert.equal(cachedRes.ok, true);
  if (cachedRes.ok) {
    assert.equal(cachedRes.payload.fromCache, true);
  }

  // 429 exhausts max 2 retries with exponential backoff (500ms -> 1000ms) -> returns cachedFallback
  let fail429Count = 0;
  const backoffDelays: number[] = [];
  const res429Exhausted = await fetchGithubReleasesPayload({
    force: true,
    env: { GITHUB_REPOSITORY: 'retry-org/retry-app' },
    fetchImpl: async () => {
      fail429Count += 1;
      return jsonResponse({ message: 'Rate limit exceeded' }, 429, {
        'retry-after': '0',
      });
    },
    sleepImpl: async (ms) => {
      backoffDelays.push(ms);
    },
  });
  assert.equal(fail429Count, 3, 'Should execute 1 initial attempt + max 2 retries');
  assert.deepEqual(backoffDelays, [500, 1000], 'Should use exponential backoff delays 500ms then 1000ms');
  assert.equal(res429Exhausted.ok, false);
  if (!res429Exhausted.ok) {
    assert.equal(res429Exhausted.httpStatus, 429);
    assert.equal(res429Exhausted.errorCode, 'GITHUB_RATE_LIMITED');
    assert.ok(res429Exhausted.cachedFallback !== null, 'Should return cachedFallback on transient API failure');
  }

  // Network failure returns NETWORK_ERROR + cachedFallback
  const resNetErr = await fetchGithubReleasesPayload({
    force: true,
    env: { GITHUB_REPOSITORY: 'retry-org/retry-app' },
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.equal(resNetErr.ok, false);
  if (!resNetErr.ok) {
    assert.equal(resNetErr.errorCode, 'NETWORK_ERROR');
    assert.equal(resNetErr.error, 'Không thể kết nối GitHub.');
    assert.ok(resNetErr.cachedFallback !== null);
  }

  // Empty releases -> NO_RELEASE_FOUND
  resetServerGithubCachesForTest();
  const resNoRelease = await fetchGithubReleasesPayload({
    env: { GITHUB_REPO: 'empty-org/empty-app', GITHUB_TOKEN: fakeToken },
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/empty-org/empty-app')) {
        return jsonResponse({ private: true }, 200);
      }
      return jsonResponse([], 200);
    },
  });
  assert.equal(resNoRelease.ok, false);
  if (!resNoRelease.ok) {
    assert.equal(resNoRelease.errorCode, 'NO_RELEASE_FOUND');
  }

  // Draft-only releases -> RELEASE_UNPUBLISHED
  resetServerGithubCachesForTest();
  const resDraftOnly = await fetchGithubReleasesPayload({
    env: { GITHUB_REPO: 'draft-org/draft-app', GITHUB_TOKEN: fakeToken },
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/draft-org/draft-app')) {
        return jsonResponse({ private: true }, 200);
      }
      return jsonResponse(
        [
          {
            id: 202,
            tag_name: 'v2.5.12',
            name: 'Draft release',
            draft: true,
            prerelease: false,
            assets: [],
          },
        ],
        200
      );
    },
  });
  assert.equal(resDraftOnly.ok, false);
  if (!resDraftOnly.ok) {
    assert.equal(resDraftOnly.errorCode, 'RELEASE_UNPUBLISHED');
  }

  // Release with 0-byte / missing APK asset -> checkGithubConnectionStatus reports ok:false + NO_APK_ASSET
  resetServerGithubCachesForTest();
  const noApkStatus = await checkGithubConnectionStatus({
    force: true,
    env: { GITHUB_REPO: 'noapk-org/noapk-app', GITHUB_TOKEN: fakeToken },
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith('/rate_limit')) {
        return jsonResponse(
          { resources: { core: { limit: 5000, remaining: 4990, used: 10, reset: 1999999999 } } },
          200
        );
      }
      if (url.endsWith('/repos/noapk-org/noapk-app')) {
        return jsonResponse({ private: true }, 200);
      }
      return jsonResponse(
        [
          {
            id: 303,
            tag_name: 'v2.5.12',
            name: 'No APK yet',
            draft: false,
            prerelease: false,
            published_at: '2026-12-24T17:50:00Z',
            assets: [
              {
                id: 1,
                name: 'broken.apk',
                size: 0,
                browser_download_url: 'https://github.com/noapk-org/noapk-app/releases/download/v2.5.12/broken.apk',
              },
            ],
          },
        ],
        200
      );
    },
  });
  assert.equal(noApkStatus.ok, false);
  assert.equal(noApkStatus.errorCode, 'NO_APK_ASSET');
  assert.equal(noApkStatus.tokenValid, true);
  assert.equal(noApkStatus.latestApkName, null);

  console.log('ALL GITHUB SYNC UNIT TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
