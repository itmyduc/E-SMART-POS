package com.esmartpos.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.OnApplyWindowInsetsListener;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_STORAGE_PERMISSION = 4102;
    private static final int REQ_OPEN_DOCUMENT_TREE = 4103;

    private static final String SAF_PREFS_NAME = "esmartpos_saf_prefs";
    private static final String KEY_SAF_TREE_URI = "saf_tree_uri";
    private static final String KEY_SAF_TREE_NAME = "saf_tree_name";
    private static final String KEY_SAF_TREE_PATH = "saf_tree_path";
    private static final String KEY_SAF_LINKED_AT = "saf_linked_at";
    private static final String KEY_SAF_LAST_ERROR = "saf_last_error";

    private static final String APP_STORAGE_FOLDER = "E-SMART_POS";
    private static final String LEGACY_STORAGE_FOLDER = "XanhSM_POS";
    private static final String BACKUP_SUBFOLDER = "Backup";
    private static final String BACKUP_DATABASE_SUBFOLDER = "Database";
    private static final String BACKUP_IMAGES_SUBFOLDER = "Images";

    private volatile boolean apkDownloadCancelled = false;
    private volatile boolean apkDownloadInProgress = false;
    private volatile boolean safPickerOpen = false;
    private volatile boolean hasResumedOnce = false;
    private volatile double safeTopDp = 0d;
    private volatile double safeRightDp = 0d;
    private volatile double safeBottomDp = 0d;
    private volatile double safeLeftDp = 0d;
    private volatile boolean safeImeOpen = false;

    private final Object oauthLock = new Object();
    private volatile ServerSocket oauthServerSocket = null;
    private volatile boolean oauthServerRunning = false;
    private volatile boolean oauthCompleted = false;
    private volatile boolean oauthInProgress = false;
    private volatile long oauthLaunchedAtMs = 0L;
    private volatile String oauthActiveNonce = "";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setupEdgeToEdgeAndSafeArea();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new AndroidPosBridge(), "AndroidPosBridge");
            webView.setDownloadListener(new DownloadListener() {
                @Override
                public void onDownloadStart(
                    String url,
                    String userAgent,
                    String contentDisposition,
                    String mimeType,
                    long contentLength
                ) {
                    if (url == null || url.startsWith("blob:") || url.startsWith("data:")) {
                        return;
                    }
                    try {
                        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                        String guessedName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                        if (!TextUtils.isEmpty(mimeType)) {
                            request.setMimeType(mimeType);
                        }
                        if (!TextUtils.isEmpty(userAgent)) {
                            request.addRequestHeader("User-Agent", userAgent);
                        }
                        request.setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                        );
                        request.setDestinationInExternalPublicDir(
                            Environment.DIRECTORY_DOWNLOADS,
                            guessedName
                        );
                        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                        if (dm != null) {
                            dm.enqueue(request);
                        }
                    } catch (Exception ignored) {
                        try {
                            Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                            viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(viewIntent);
                        } catch (Exception ignored2) {
                            // Ignore unhandled external download errors
                        }
                    }
                }
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        requestRefreshSafeAreaInsets();
        if (!hasResumedOnce) {
            hasResumedOnce = true;
            return;
        }
        // If user returns from Chrome Custom Tabs without finishing OAuth, emit cancellation cleanly after a brief grace window.
        if (oauthInProgress && !oauthCompleted && (System.currentTimeMillis() - oauthLaunchedAtMs > 1200L)) {
            final String pendingNonce = oauthActiveNonce;
            new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (oauthInProgress && !oauthCompleted && pendingNonce.equals(oauthActiveNonce)) {
                        cancelPendingOAuthSession(true);
                    }
                }
            }, 950L);
        }

        // Re-check persisted SAF status on resume (e.g., returning from Android Settings)
        // and push immediately to WebView without reloading the app or prompting again.
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject status = evaluateSafFolderStatus(false);
                    emitSafStatusToWebView(status, "resume");
                } catch (Exception ignored) {
                    // Never crash on resume check
                }
            }
        }).start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent == null || intent.getData() == null) return;
        Uri data = intent.getData();
        if ("esmartpos".equalsIgnoreCase(data.getScheme()) && "oauth-complete".equalsIgnoreCase(data.getHost())) {
            String cancelledParam = data.getQueryParameter("cancelled");
            String returnedNonce = data.getQueryParameter("nonce");
            if ("1".equals(cancelledParam) && oauthInProgress && !oauthCompleted
                && (TextUtils.isEmpty(returnedNonce) || returnedNonce.equals(oauthActiveNonce))) {
                cancelPendingOAuthSession(true);
            }
        }
    }

    @Override
    public void onDestroy() {
        stopOAuthLoopbackServer();
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_OPEN_DOCUMENT_TREE) {
            safPickerOpen = false;
            handleOpenDocumentTreeResult(resultCode, data);
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_STORAGE_PERMISSION) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        JSONObject status = evaluateSafFolderStatus(false);
                        emitSafStatusToWebView(status, "permission_result");
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }).start();
        }
    }

    private void setupEdgeToEdgeAndSafeArea() {
        Window window = getWindow();
        if (window == null) return;

        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }

        View contentView = findViewById(android.R.id.content);
        View targetView = contentView != null ? contentView : decorView;
        if (targetView == null) return;

        ViewCompat.setOnApplyWindowInsetsListener(targetView, new OnApplyWindowInsetsListener() {
            @NonNull
            @Override
            public WindowInsetsCompat onApplyWindowInsets(
                @NonNull View view,
                @NonNull WindowInsetsCompat windowInsets
            ) {
                Insets barsAndCutout = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime())
                    || imeInsets.bottom > barsAndCutout.bottom;

                // Keep keyboard resizing active when DecorFitsSystemWindows=false
                int bottomImePad = imeVisible ? Math.max(0, imeInsets.bottom) : 0;
                view.setPadding(0, 0, 0, bottomImePad);

                float rawDensity = getResources().getDisplayMetrics().density;
                float density = rawDensity > 0f ? rawDensity : 1f;

                safeTopDp = roundSafeInsetDp(barsAndCutout.top / density);
                safeRightDp = roundSafeInsetDp(barsAndCutout.right / density);
                safeBottomDp = imeVisible ? 0d : roundSafeInsetDp(barsAndCutout.bottom / density);
                safeLeftDp = roundSafeInsetDp(barsAndCutout.left / density);
                safeImeOpen = imeVisible;

                pushSafeAreaInsetsToWebView();
                return WindowInsetsCompat.CONSUMED;
            }
        });
        ViewCompat.requestApplyInsets(targetView);
    }

    private void requestRefreshSafeAreaInsets() {
        Window window = getWindow();
        if (window == null) return;
        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }
        View targetView = findViewById(android.R.id.content);
        if (targetView == null) {
            targetView = decorView;
        }
        if (targetView != null) {
            ViewCompat.requestApplyInsets(targetView);
        }
        pushSafeAreaInsetsToWebView();
    }

    private static double roundSafeInsetDp(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value) || value <= 0d) {
            return 0d;
        }
        return Math.round(value * 100.0d) / 100.0d;
    }

    private JSONObject buildSafeAreaJson() {
        JSONObject json = new JSONObject();
        try {
            json.put("top", safeTopDp);
            json.put("right", safeRightDp);
            json.put("bottom", safeBottomDp);
            json.put("left", safeLeftDp);
            json.put("imeOpen", safeImeOpen);
        } catch (Exception ignored) {
            // Ignore JSON error
        }
        return json;
    }

    private void pushSafeAreaInsetsToWebView() {
        final String payloadJson = buildSafeAreaJson().toString();
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                String quotedPayload = JSONObject.quote(payloadJson);
                String js =
                    "(function(){try{var p=JSON.parse(" + quotedPayload + ");"
                        + "var root=document.documentElement;"
                        + "if(root&&root.style){"
                        + "root.style.setProperty('--android-safe-top',(Number(p.top)||0)+'px');"
                        + "root.style.setProperty('--android-safe-right',(Number(p.right)||0)+'px');"
                        + "root.style.setProperty('--android-safe-bottom',(Number(p.bottom)||0)+'px');"
                        + "root.style.setProperty('--android-safe-left',(Number(p.left)||0)+'px');"
                        + "if(p.imeOpen){root.classList.add('esmart-ime-open');}else{root.classList.remove('esmart-ime-open');}"
                        + "}"
                        + "window.__esmartAndroidSafeArea=p;"
                        + "window.dispatchEvent(new CustomEvent('esmart-safe-area-change',{detail:p}));"
                        + "}catch(e){}})();";
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private SharedPreferences getSafPrefs() {
        return getSharedPreferences(SAF_PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static String extractReadableFolderPath(Uri treeUri) {
        if (treeUri == null) return "";
        try {
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            if (!TextUtils.isEmpty(treeDocId)) {
                int colonIdx = treeDocId.indexOf(':');
                if (colonIdx >= 0) {
                    String volume = treeDocId.substring(0, colonIdx);
                    String relPath = treeDocId.substring(colonIdx + 1)
                        .replaceAll("^/+|/+$", "");
                    if ("primary".equalsIgnoreCase(volume)) {
                        return relPath.isEmpty() ? "Bộ nhớ trong" : relPath;
                    }
                    return relPath.isEmpty() ? volume : (volume + "/" + relPath);
                }
                return treeDocId;
            }
        } catch (Exception ignored) {
            // Fall through to segment parsing
        }
        String last = treeUri.getLastPathSegment();
        return last != null ? last : treeUri.toString();
    }

    private static String extractFolderNameFromPath(String displayPath, String fallback) {
        if (TextUtils.isEmpty(displayPath)) return fallback;
        String trimmed = displayPath.trim().replace('\\', '/').replaceAll("/+$", "");
        int idx = trimmed.lastIndexOf('/');
        String name = idx >= 0 ? trimmed.substring(idx + 1).trim() : trimmed;
        return name.isEmpty() ? fallback : name;
    }

    private String queryDocumentDisplayName(Uri treeUri, String docId) {
        Cursor cursor = null;
        try {
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            cursor = getContentResolver().query(
                docUri,
                new String[] {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                },
                null,
                null,
                null
            );
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                if (nameIdx >= 0) {
                    String displayName = cursor.getString(nameIdx);
                    if (!TextUtils.isEmpty(displayName)) {
                        return displayName.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {
                    // Ignore close error
                }
            }
        }
        return null;
    }

    private boolean verifyTreeRootExists(Uri treeUri, String[] outDisplayName) {
        Cursor cursor = null;
        try {
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            if (TextUtils.isEmpty(treeDocId)) return false;
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
            cursor = getContentResolver().query(
                docUri,
                new String[] {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                },
                null,
                null,
                null
            );
            if (cursor != null && cursor.moveToFirst()) {
                int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                if (mimeIdx >= 0) {
                    String mime = cursor.getString(mimeIdx);
                    if (mime != null && !DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        return false;
                    }
                }
                if (outDisplayName != null && outDisplayName.length > 0) {
                    int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                    if (nameIdx >= 0) {
                        outDisplayName[0] = cursor.getString(nameIdx);
                    }
                }
                return true;
            }
            return false;
        } catch (SecurityException se) {
            return false;
        } catch (IllegalArgumentException iae) {
            return false;
        } catch (Exception ex) {
            return false;
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {
                    // Ignore close error
                }
            }
        }
    }

    private UriPermission findPersistedPermission(Uri targetUri) {
        if (targetUri == null) return null;
        try {
            List<UriPermission> perms = getContentResolver().getPersistedUriPermissions();
            if (perms == null) return null;
            String targetStr = targetUri.toString();
            for (UriPermission perm : perms) {
                if (perm != null && perm.getUri() != null && targetStr.equals(perm.getUri().toString())) {
                    return perm;
                }
            }
        } catch (Exception ignored) {
            return null;
        }
        return null;
    }

    private Uri tryRecoverPersistedTreeUri() {
        try {
            List<UriPermission> perms = getContentResolver().getPersistedUriPermissions();
            if (perms == null) return null;
            Uri bestReadWrite = null;
            long bestTime = -1L;
            for (UriPermission perm : perms) {
                if (perm == null || perm.getUri() == null) continue;
                if (!perm.isReadPermission() || !perm.isWritePermission()) continue;
                Uri candidate = perm.getUri();
                if (!DocumentsContract.isTreeUri(candidate)) continue;
                if (perm.getPersistedTime() >= bestTime) {
                    bestTime = perm.getPersistedTime();
                    bestReadWrite = candidate;
                }
            }
            return bestReadWrite;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String findChildDocId(Uri treeUri, String parentDocId, String targetName, boolean expectDir) {
        Cursor cursor = null;
        try {
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
            cursor = getContentResolver().query(
                childrenUri,
                new String[] {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                },
                null,
                null,
                null
            );
            if (cursor == null) return null;
            int idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
            while (cursor.moveToNext()) {
                if (idIdx < 0 || nameIdx < 0) continue;
                String name = cursor.getString(nameIdx);
                if (!targetName.equals(name)) continue;
                String mime = mimeIdx >= 0 ? cursor.getString(mimeIdx) : "";
                boolean isDir = DocumentsContract.Document.MIME_TYPE_DIR.equals(mime);
                if (isDir == expectDir) {
                    return cursor.getString(idIdx);
                }
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {
                    // Ignore
                }
            }
        }
        return null;
    }

    private String ensureChildDirectoryId(Uri treeUri, String parentDocId, String dirName, boolean create) {
        String existingId = findChildDocId(treeUri, parentDocId, dirName, true);
        if (!TextUtils.isEmpty(existingId)) {
            return existingId;
        }
        if (!create) return null;
        try {
            Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parentDocId);
            Uri created = DocumentsContract.createDocument(
                getContentResolver(),
                parentUri,
                DocumentsContract.Document.MIME_TYPE_DIR,
                dirName
            );
            if (created != null) {
                return DocumentsContract.getDocumentId(created);
            }
        } catch (Exception ignored) {
            // Re-check in case HyperOS created the dir despite returning null/error
            return findChildDocId(treeUri, parentDocId, dirName, true);
        }
        return null;
    }

    private String resolveBackupDatabaseDocId(Uri treeUri, String rootFolderName, boolean create) {
        String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
        if (TextUtils.isEmpty(treeDocId)) return null;
        String safeName = rootFolderName == null ? "" : rootFolderName.trim();
        if (LEGACY_STORAGE_FOLDER.equals(safeName)) {
            return null;
        }
        String backupDocId;
        if (BACKUP_SUBFOLDER.equals(safeName)) {
            backupDocId = treeDocId;
        } else if (BACKUP_DATABASE_SUBFOLDER.equals(safeName)) {
            return treeDocId;
        } else if (APP_STORAGE_FOLDER.equals(safeName)) {
            backupDocId = ensureChildDirectoryId(treeUri, treeDocId, BACKUP_SUBFOLDER, create);
        } else {
            String appDocId = ensureChildDirectoryId(treeUri, treeDocId, APP_STORAGE_FOLDER, create);
            if (TextUtils.isEmpty(appDocId)) return null;
            backupDocId = ensureChildDirectoryId(treeUri, appDocId, BACKUP_SUBFOLDER, create);
        }
        if (TextUtils.isEmpty(backupDocId)) return null;
        return ensureChildDirectoryId(treeUri, backupDocId, BACKUP_DATABASE_SUBFOLDER, create);
    }

    private String resolveBackupImagesDocId(Uri treeUri, String rootFolderName, boolean create) {
        String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
        if (TextUtils.isEmpty(treeDocId)) return null;
        String safeName = rootFolderName == null ? "" : rootFolderName.trim();
        if (LEGACY_STORAGE_FOLDER.equals(safeName)) {
            return null;
        }
        String backupDocId;
        if (BACKUP_SUBFOLDER.equals(safeName)) {
            backupDocId = treeDocId;
        } else if (APP_STORAGE_FOLDER.equals(safeName)) {
            backupDocId = ensureChildDirectoryId(treeUri, treeDocId, BACKUP_SUBFOLDER, create);
        } else {
            String appDocId = ensureChildDirectoryId(treeUri, treeDocId, APP_STORAGE_FOLDER, create);
            if (TextUtils.isEmpty(appDocId)) return null;
            backupDocId = ensureChildDirectoryId(treeUri, appDocId, BACKUP_SUBFOLDER, create);
        }
        if (TextUtils.isEmpty(backupDocId)) return null;
        return ensureChildDirectoryId(treeUri, backupDocId, BACKUP_IMAGES_SUBFOLDER, create);
    }

    private static byte[] readAllBytes(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int read;
        while ((read = in.read(buf)) != -1) {
            bos.write(buf, 0, read);
        }
        return bos.toByteArray();
    }

    private boolean[] runSafIoProbe(Uri treeUri, String[] outError) {
        // Returns [writeOk, readOk, deleteOk]
        boolean writeOk = false;
        boolean readOk = false;
        boolean deleteOk = false;
        Uri probeDocUri = null;
        ContentResolver resolver = getContentResolver();
        try {
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
            String stamp = String.valueOf(System.currentTimeMillis());
            String probeFileName = ".esmartpos_saf_probe_" + stamp + ".tmp";
            String expectedPayload = "ESMARTPOS_SAF_OK_" + stamp;

            probeDocUri = DocumentsContract.createDocument(
                resolver,
                parentUri,
                "text/plain",
                probeFileName
            );
            if (probeDocUri == null) {
                if (outError != null && outError.length > 0) {
                    outError[0] = "Không thể tạo tệp thử nghiệm trong thư mục đã chọn.";
                }
                return new boolean[] { false, false, false };
            }

            try (OutputStream os = resolver.openOutputStream(probeDocUri, "wt")) {
                if (os == null) {
                    throw new IllegalStateException("Không mở được luồng ghi vào thư mục đã chọn.");
                }
                os.write(expectedPayload.getBytes(StandardCharsets.UTF_8));
                os.flush();
                writeOk = true;
            }

            try (InputStream is = resolver.openInputStream(probeDocUri)) {
                if (is == null) {
                    throw new IllegalStateException("Không mở được luồng đọc từ thư mục đã chọn.");
                }
                String actualPayload = new String(readAllBytes(is), StandardCharsets.UTF_8);
                readOk = expectedPayload.equals(actualPayload);
            }

            try {
                deleteOk = DocumentsContract.deleteDocument(resolver, probeDocUri);
                probeDocUri = null;
            } catch (Exception delEx) {
                deleteOk = false;
            }
        } catch (SecurityException se) {
            if (outError != null && outError.length > 0) {
                outError[0] = "Hệ thống đã thu hồi quyền truy cập thư mục đã chọn. Vui lòng cấp lại quyền.";
            }
        } catch (Exception ex) {
            if (outError != null && outError.length > 0) {
                String msg = ex.getMessage();
                outError[0] = msg != null && !msg.trim().isEmpty()
                    ? msg
                    : "Không thể xác minh quyền tạo/đọc/ghi/xóa trên thư mục đã chọn.";
            }
        } finally {
            if (probeDocUri != null) {
                try {
                    DocumentsContract.deleteDocument(resolver, probeDocUri);
                } catch (Exception ignored) {
                    // Best-effort cleanup
                }
            }
        }
        return new boolean[] { writeOk, readOk, deleteOk };
    }

    private JSONObject evaluateSafFolderStatus(boolean runWriteProbe) {
        JSONObject out = new JSONObject();
        SharedPreferences prefs = getSafPrefs();
        String savedUriStr = prefs.getString(KEY_SAF_TREE_URI, "");
        String savedName = prefs.getString(KEY_SAF_TREE_NAME, "");
        String savedPath = prefs.getString(KEY_SAF_TREE_PATH, "");
        long linkedAt = prefs.getLong(KEY_SAF_LINKED_AT, 0L);

        // If SharedPreferences was cleared but Android still holds a valid persisted read/write tree URI, recover it automatically.
        if (TextUtils.isEmpty(savedUriStr)) {
            Uri recovered = tryRecoverPersistedTreeUri();
            if (recovered != null) {
                String[] queriedName = new String[] { null };
                if (verifyTreeRootExists(recovered, queriedName)) {
                    savedUriStr = recovered.toString();
                    savedPath = extractReadableFolderPath(recovered);
                    savedName = !TextUtils.isEmpty(queriedName[0])
                        ? queriedName[0].trim()
                        : extractFolderNameFromPath(savedPath, "Thư mục đã chọn");
                    linkedAt = System.currentTimeMillis();
                    prefs.edit()
                        .putString(KEY_SAF_TREE_URI, savedUriStr)
                        .putString(KEY_SAF_TREE_NAME, savedName)
                        .putString(KEY_SAF_TREE_PATH, savedPath)
                        .putLong(KEY_SAF_LINKED_AT, linkedAt)
                        .putString(KEY_SAF_LAST_ERROR, "")
                        .commit();
                }
            }
        }

        try {
            out.put("checkedAt", System.currentTimeMillis());
            out.put("hasLegacyPermission", hasLegacyStoragePermission());

            if (TextUtils.isEmpty(savedUriStr)) {
                out.put("status", "unlinked");
                out.put("linked", false);
                out.put("treeUri", "");
                out.put("folderName", "");
                out.put("displayPath", "");
                out.put("hasRead", false);
                out.put("hasWrite", false);
                out.put("probeOk", false);
                out.put("probeRead", false);
                out.put("probeWrite", false);
                out.put("probeDelete", false);
                out.put("linkedAt", 0L);
                out.put("errorCode", "NO_URI");
                out.put("message", "Chưa liên kết thư mục hệ thống. Nhấn \"Chọn thư mục lưu trữ\" để cấp quyền đọc/ghi.");
                return out;
            }

            Uri treeUri = Uri.parse(savedUriStr);
            if (TextUtils.isEmpty(savedPath)) {
                savedPath = extractReadableFolderPath(treeUri);
            }
            if (TextUtils.isEmpty(savedName)) {
                savedName = extractFolderNameFromPath(savedPath, "Thư mục đã chọn");
            }

            UriPermission perm = findPersistedPermission(treeUri);
            boolean hasRead = perm != null && perm.isReadPermission();
            boolean hasWrite = perm != null && perm.isWritePermission();

            out.put("treeUri", savedUriStr);
            out.put("folderName", savedName);
            out.put("displayPath", savedPath);
            out.put("hasRead", hasRead);
            out.put("hasWrite", hasWrite);
            out.put("linkedAt", linkedAt);

            if (!hasRead || !hasWrite) {
                String errCode = (hasRead && !hasWrite) ? "READ_ONLY" : "PERMISSION_REVOKED";
                String msg = (hasRead && !hasWrite)
                    ? "Thư mục \"" + savedPath + "\" chỉ còn quyền đọc (thiếu quyền ghi). Vui lòng cấp lại quyền."
                    : "Quyền truy cập thư mục \"" + savedPath + "\" đã hết hiệu lực hoặc bị thu hồi. Vui lòng cấp lại quyền.";
                out.put("status", "permission_lost");
                out.put("linked", false);
                out.put("probeOk", false);
                out.put("probeRead", false);
                out.put("probeWrite", false);
                out.put("probeDelete", false);
                out.put("errorCode", errCode);
                out.put("message", msg);
                return out;
            }

            String[] liveName = new String[] { null };
            boolean rootExists = verifyTreeRootExists(treeUri, liveName);
            if (!rootExists) {
                out.put("status", "permission_lost");
                out.put("linked", false);
                out.put("probeOk", false);
                out.put("probeRead", false);
                out.put("probeWrite", false);
                out.put("probeDelete", false);
                out.put("errorCode", "URI_NOT_FOUND");
                out.put("message", "Thư mục \"" + savedPath + "\" không còn tồn tại hoặc không thể truy cập. Vui lòng chọn lại thư mục.");
                return out;
            }

            if (!TextUtils.isEmpty(liveName[0]) && !liveName[0].trim().equals(savedName)) {
                savedName = liveName[0].trim();
                out.put("folderName", savedName);
                prefs.edit().putString(KEY_SAF_TREE_NAME, savedName).apply();
            }

            if (runWriteProbe) {
                String[] probeErr = new String[] { "" };
                boolean[] probe = runSafIoProbe(treeUri, probeErr);
                boolean probeOk = probe[0] && probe[1];
                out.put("probeWrite", probe[0]);
                out.put("probeRead", probe[1]);
                out.put("probeDelete", probe[2]);
                out.put("probeOk", probeOk);
                if (!probeOk) {
                    String errMsg = !TextUtils.isEmpty(probeErr[0])
                        ? probeErr[0]
                        : "Không thể đọc/ghi vào thư mục \"" + savedPath + "\". Vui lòng cấp lại quyền hoặc chọn thư mục khác.";
                    prefs.edit().putString(KEY_SAF_LAST_ERROR, errMsg).apply();
                    out.put("status", "permission_lost");
                    out.put("linked", false);
                    out.put("errorCode", "PROBE_FAILED");
                    out.put("message", errMsg);
                    return out;
                }
                prefs.edit().putString(KEY_SAF_LAST_ERROR, "").commit();
            } else {
                // Fast check without spawning a temp file on every render
                out.put("probeWrite", true);
                out.put("probeRead", true);
                out.put("probeDelete", true);
                out.put("probeOk", true);
            }

            out.put("status", "linked");
            out.put("linked", true);
            out.put("errorCode", "");
            out.put("message", "Đã liên kết thư mục \"" + savedPath + "\" với đầy đủ quyền đọc & ghi.");
            return out;
        } catch (Exception ex) {
            try {
                out.put("status", "permission_lost");
                out.put("linked", false);
                out.put("probeOk", false);
                out.put("errorCode", "PROBE_FAILED");
                out.put("message", ex.getMessage() != null ? ex.getMessage() : "Lỗi kiểm tra quyền thư mục hệ thống.");
            } catch (Exception ignored) {
                // Ignore JSON error
            }
            return out;
        }
    }

    private void emitSafStatusToWebView(final JSONObject statusObj, final String eventType) {
        if (statusObj == null) return;
        try {
            statusObj.put("event", eventType != null ? eventType : "status");
        } catch (Exception ignored) {
            // Ignore
        }
        final String payloadJson = statusObj.toString();
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                String quotedPayload = JSONObject.quote(payloadJson);
                String js =
                    "(function(){try{var p=JSON.parse(" + quotedPayload + ");"
                        + "window.__esmartLastSafStatus=p;"
                        + "if(typeof window.__esmartSafStatusChanged==='function'){window.__esmartSafStatusChanged(p);}"
                        + "window.dispatchEvent(new CustomEvent('esmart-saf-status-changed',{detail:p}));"
                        + "}catch(e){}})();";
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void handleOpenDocumentTreeResult(final int resultCode, final Intent data) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
                        // User cancelled folder selection — keep any previously valid persisted URI intact!
                        JSONObject current = evaluateSafFolderStatus(false);
                        current.put("cancelled", true);
                        emitSafStatusToWebView(current, "cancelled");
                        return;
                    }

                    Uri treeUri = data.getData();
                    String previousUriStr = getSafPrefs().getString(KEY_SAF_TREE_URI, "");

                    int rawFlags = data.getFlags();
                    int takeFlags = rawFlags & (
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    );
                    // Xiaomi HyperOS / OEM pickers occasionally omit flag bits in result Intent despite granting tree access.
                    if (takeFlags == 0) {
                        takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    }

                    boolean persisted = false;
                    String persistError = "";
                    try {
                        getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
                        persisted = true;
                    } catch (SecurityException se) {
                        // Retry explicitly with READ | WRITE in case rawFlags omitted one bit or HyperOS quirked
                        try {
                            getContentResolver().takePersistableUriPermission(
                                treeUri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            );
                            persisted = true;
                        } catch (Exception se2) {
                            persistError = se2.getMessage() != null ? se2.getMessage() : se.getMessage();
                        }
                    } catch (Exception ex) {
                        persistError = ex.getMessage();
                    }

                    if (!persisted) {
                        JSONObject fail = evaluateSafFolderStatus(false);
                        fail.put("selectionError", true);
                        fail.put("errorCode", "NOT_PERSISTABLE");
                        fail.put(
                            "message",
                            "Không thể lưu quyền lâu dài cho thư mục vừa chọn"
                                + (!TextUtils.isEmpty(persistError) ? " (" + persistError + ")" : "")
                                + ". Trên Xiaomi HyperOS, hãy chọn thư mục trong Bộ nhớ trong (ví dụ: Documents) bằng trình quản lý Tệp hệ thống."
                        );
                        emitSafStatusToWebView(fail, "error");
                        return;
                    }

                    // Run real create/write/read/delete probe on the newly chosen folder BEFORE replacing old link
                    String[] probeErr = new String[] { "" };
                    boolean[] probe = runSafIoProbe(treeUri, probeErr);
                    if (!probe[0] || !probe[1]) {
                        try {
                            getContentResolver().releasePersistableUriPermission(
                                treeUri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            );
                        } catch (Exception ignored) {
                            // Ignore cleanup
                        }
                        JSONObject fail = evaluateSafFolderStatus(false);
                        fail.put("selectionError", true);
                        fail.put("errorCode", "PROBE_FAILED");
                        fail.put(
                            "message",
                            !TextUtils.isEmpty(probeErr[0])
                                ? probeErr[0]
                                : "Thư mục vừa chọn không cho phép đọc/ghi tệp. Hãy chọn thư mục khác (ví dụ: Documents hoặc Download/E-SMART_POS)."
                        );
                        emitSafStatusToWebView(fail, "error");
                        return;
                    }

                    // Resolve human-readable folder name and path
                    String displayPath = extractReadableFolderPath(treeUri);
                    String[] liveName = new String[] { null };
                    String folderName;
                    if (verifyTreeRootExists(treeUri, liveName) && !TextUtils.isEmpty(liveName[0])) {
                        folderName = liveName[0].trim();
                    } else {
                        folderName = extractFolderNameFromPath(displayPath, "Thư mục lưu trữ");
                    }

                    // Persist synchronously via commit() so cold exit / reboot immediately after selection retains URI
                    getSafPrefs().edit()
                        .putString(KEY_SAF_TREE_URI, treeUri.toString())
                        .putString(KEY_SAF_TREE_NAME, folderName)
                        .putString(KEY_SAF_TREE_PATH, displayPath)
                        .putLong(KEY_SAF_LINKED_AT, System.currentTimeMillis())
                        .putString(KEY_SAF_LAST_ERROR, "")
                        .commit();

                    // Release old persisted URI only after the new URI passed verification and saved cleanly
                    if (!TextUtils.isEmpty(previousUriStr) && !previousUriStr.equals(treeUri.toString())) {
                        try {
                            getContentResolver().releasePersistableUriPermission(
                                Uri.parse(previousUriStr),
                                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            );
                        } catch (Exception ignored) {
                            // Ignore if already revoked
                        }
                    }

                    JSONObject ok = new JSONObject();
                    ok.put("status", "linked");
                    ok.put("linked", true);
                    ok.put("treeUri", treeUri.toString());
                    ok.put("folderName", folderName);
                    ok.put("displayPath", displayPath);
                    ok.put("hasRead", true);
                    ok.put("hasWrite", true);
                    ok.put("probeOk", true);
                    ok.put("probeRead", probe[1]);
                    ok.put("probeWrite", probe[0]);
                    ok.put("probeDelete", probe[2]);
                    ok.put("linkedAt", getSafPrefs().getLong(KEY_SAF_LINKED_AT, System.currentTimeMillis()));
                    ok.put("checkedAt", System.currentTimeMillis());
                    ok.put("errorCode", "");
                    ok.put("message", "Đã liên kết thư mục \"" + displayPath + "\" với đầy đủ quyền đọc & ghi.");
                    emitSafStatusToWebView(ok, "granted");
                } catch (Exception ex) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("status", "permission_lost");
                        err.put("linked", false);
                        err.put("probeOk", false);
                        err.put("selectionError", true);
                        err.put("errorCode", "UNKNOWN");
                        err.put("message", ex.getMessage() != null ? ex.getMessage() : "Không thể hoàn tất liên kết thư mục SAF.");
                        emitSafStatusToWebView(err, "error");
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }
        }).start();
    }

    private boolean hasLegacyStoragePermission() {
        // Android 10+ (API 29+) uses Scoped Storage / MediaStore / SAF without WRITE_EXTERNAL_STORAGE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return true;
        }
        return ContextCompat.checkSelfPermission(
            MainActivity.this,
            Manifest.permission.WRITE_EXTERNAL_STORAGE
        ) == PackageManager.PERMISSION_GRANTED;
    }

    private static String sanitizeFileName(String rawName, String fallbackName) {
        String base = rawName == null ? "" : rawName.trim();
        int slashIdx = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
        if (slashIdx >= 0) {
            base = base.substring(slashIdx + 1);
        }
        base = base.replaceAll("[\\r\\n\\t:*?\"<>|]+", "_");
        if (base.isEmpty() || ".".equals(base) || "..".equals(base)) {
            return fallbackName;
        }
        return base;
    }

    private static String sanitizeSubfolder(String rawSubfolder, String fallbackSubfolder) {
        if (rawSubfolder == null || rawSubfolder.trim().isEmpty()) {
            return fallbackSubfolder;
        }
        String cleaned = rawSubfolder
            .trim()
            .replace('\\', '/')
            .replaceAll("\\.\\.", "")
            .replaceAll("^/+|/+$", "");
        return cleaned.isEmpty() ? fallbackSubfolder : cleaned;
    }

    private static String inferMimeType(String fileName, String explicitMime) {
        if (explicitMime != null && !explicitMime.trim().isEmpty()) {
            return explicitMime.trim();
        }
        String lower = fileName.toLowerCase(Locale.US);
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".pdf")) return "application/pdf";
        return "image/png";
    }

    private static byte[] decodeBase64Payload(String base64Input) {
        if (base64Input == null) {
            throw new IllegalArgumentException("Dữ liệu tệp trống.");
        }
        String cleaned = base64Input.trim();
        int commaIdx = cleaned.indexOf(',');
        if (commaIdx >= 0 && cleaned.substring(0, commaIdx).contains("base64")) {
            cleaned = cleaned.substring(commaIdx + 1);
        }
        return Base64.decode(cleaned, Base64.DEFAULT);
    }

    private class AndroidPosBridge {
        @JavascriptInterface
        public String getSafFolderStatus() {
            return evaluateSafFolderStatus(false).toString();
        }

        @JavascriptInterface
        public String verifySafFolderAccess() {
            return evaluateSafFolderStatus(true).toString();
        }

        @JavascriptInterface
        public String getPersistedSafDirectory() {
            JSONObject status = evaluateSafFolderStatus(false);
            if (status.optBoolean("linked", false)) {
                return status.optString("treeUri", "");
            }
            return "";
        }

        @JavascriptInterface
        public boolean openSafDirectoryPicker() {
            if (safPickerOpen) {
                return true;
            }
            safPickerOpen = true;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        intent.addFlags(
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                        );
                        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
                        intent.putExtra("android.content.extra.SHOW_ADVANCED", true);

                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            String existingUriStr = getSafPrefs().getString(KEY_SAF_TREE_URI, "");
                            if (!TextUtils.isEmpty(existingUriStr)) {
                                try {
                                    Uri existingTree = Uri.parse(existingUriStr);
                                    String docId = DocumentsContract.getTreeDocumentId(existingTree);
                                    if (!TextUtils.isEmpty(docId)) {
                                        Uri initialUri = DocumentsContract.buildDocumentUriUsingTree(existingTree, docId);
                                        intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
                                    }
                                } catch (Exception ignored) {
                                    // Optional hint — ignore on OEM devices that reject it
                                }
                            }
                        }

                        startActivityForResult(intent, REQ_OPEN_DOCUMENT_TREE);
                    } catch (Exception ex) {
                        safPickerOpen = false;
                        try {
                            JSONObject err = new JSONObject();
                            err.put("status", "permission_lost");
                            err.put("linked", false);
                            err.put("selectionError", true);
                            err.put("errorCode", "PICKER_UNAVAILABLE");
                            err.put("message", "Không thể mở trình chọn thư mục hệ thống Android: " + (ex.getMessage() != null ? ex.getMessage() : "Không tìm thấy ứng dụng Tệp."));
                            emitSafStatusToWebView(err, "error");
                        } catch (Exception ignored) {
                            // Ignore
                        }
                    }
                }
            });
            return true;
        }

        @JavascriptInterface
        public String saveJsonToSafBackup(String fileName, String jsonContent) {
            try {
                JSONObject status = evaluateSafFolderStatus(false);
                if (!status.optBoolean("linked", false)) {
                    return "ERR:" + status.optString("message", "Chưa liên kết thư mục hệ thống.");
                }
                String safeName = sanitizeFileName(fileName, "backup_" + System.currentTimeMillis() + ".json");
                Uri treeUri = Uri.parse(status.optString("treeUri", ""));
                String folderName = status.optString("folderName", "");
                String dbDocId = resolveBackupDatabaseDocId(treeUri, folderName, true);
                if (TextUtils.isEmpty(dbDocId)) {
                    return "ERR:Không thể tạo hoặc mở thư mục con E-SMART_POS/Backup/Database trong thư mục đã liên kết.";
                }

                ContentResolver resolver = getContentResolver();
                String existingFileId = findChildDocId(treeUri, dbDocId, safeName, false);
                Uri docUri;
                if (!TextUtils.isEmpty(existingFileId)) {
                    docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, existingFileId);
                } else {
                    Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, dbDocId);
                    docUri = DocumentsContract.createDocument(resolver, parentUri, "application/json", safeName);
                }
                if (docUri == null) {
                    return "ERR:Không thể tạo tệp JSON trong thư mục đã liên kết.";
                }
                byte[] bytes = (jsonContent != null ? jsonContent : "").getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = resolver.openOutputStream(docUri, "wt")) {
                    if (os == null) {
                        return "ERR:Không mở được luồng ghi vào tệp JSON.";
                    }
                    os.write(bytes);
                    os.flush();
                }
                return "OK:" + status.optString("displayPath", folderName) + "/" + safeName;
            } catch (SecurityException se) {
                return "ERR:Quyền truy cập thư mục đã bị thu hồi. Vui lòng cấp lại quyền.";
            } catch (Exception ex) {
                return "ERR:" + (ex.getMessage() != null ? ex.getMessage() : "Không thể ghi tệp JSON vào thư mục liên kết.");
            }
        }

        @JavascriptInterface
        public String listSafBackupJsonFiles() {
            JSONObject result = new JSONObject();
            JSONArray filesArr = new JSONArray();
            try {
                JSONObject status = evaluateSafFolderStatus(false);
                if (!status.optBoolean("linked", false)) {
                    result.put("ok", false);
                    result.put("error", status.optString("message", "Chưa liên kết thư mục hệ thống."));
                    result.put("files", filesArr);
                    return result.toString();
                }
                Uri treeUri = Uri.parse(status.optString("treeUri", ""));
                String folderName = status.optString("folderName", "");
                String dbDocId = resolveBackupDatabaseDocId(treeUri, folderName, false);
                int imageCount = 0;

                if (!TextUtils.isEmpty(dbDocId)) {
                    collectJsonFilesFromSafDir(treeUri, dbDocId, filesArr, false);
                }
                String imgDocId = resolveBackupImagesDocId(treeUri, folderName, false);
                if (!TextUtils.isEmpty(imgDocId)) {
                    imageCount += countFilesInSafDir(treeUri, imgDocId);
                }

                // Read-only scan of legacy XanhSM_POS/Backup/{Database,Images} if present
                int legacyCount = 0;
                int legacyImageCount = 0;
                try {
                    String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
                    String legacyAppId = LEGACY_STORAGE_FOLDER.equals(folderName)
                        ? treeDocId
                        : findChildDocId(treeUri, treeDocId, LEGACY_STORAGE_FOLDER, true);
                    if (!TextUtils.isEmpty(legacyAppId)) {
                        String legacyBackupId = findChildDocId(treeUri, legacyAppId, BACKUP_SUBFOLDER, true);
                        if (!TextUtils.isEmpty(legacyBackupId)) {
                            String legacyDbId = findChildDocId(treeUri, legacyBackupId, BACKUP_DATABASE_SUBFOLDER, true);
                            if (!TextUtils.isEmpty(legacyDbId)) {
                                legacyCount = collectJsonFilesFromSafDir(treeUri, legacyDbId, filesArr, true);
                            }
                            String legacyImgId = findChildDocId(treeUri, legacyBackupId, BACKUP_IMAGES_SUBFOLDER, true);
                            if (!TextUtils.isEmpty(legacyImgId)) {
                                legacyImageCount = countFilesInSafDir(treeUri, legacyImgId);
                            }
                        }
                    }
                } catch (Exception ignored) {
                    // Legacy folder lookup is best-effort read-only
                }

                result.put("ok", true);
                result.put("files", filesArr);
                result.put("imageCount", imageCount + legacyImageCount);
                result.put("legacyFoundCount", legacyCount);
                result.put("legacyImageCount", legacyImageCount);
                return result.toString();
            } catch (Exception ex) {
                try {
                    result.put("ok", false);
                    result.put("error", ex.getMessage() != null ? ex.getMessage() : "Không thể đọc thư mục SAF.");
                    result.put("files", filesArr);
                } catch (Exception ignored) {
                    // Ignore
                }
                return result.toString();
            }
        }

        private int collectJsonFilesFromSafDir(Uri treeUri, String dirDocId, JSONArray outArr, boolean isLegacy) {
            int count = 0;
            Cursor cursor = null;
            try {
                Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dirDocId);
                cursor = getContentResolver().query(
                    childrenUri,
                    new String[] {
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE,
                        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                        DocumentsContract.Document.COLUMN_SIZE,
                    },
                    null,
                    null,
                    null
                );
                if (cursor == null) return 0;
                int idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                int modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
                int sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
                while (cursor.moveToNext()) {
                    if (idIdx < 0 || nameIdx < 0) continue;
                    String docId = cursor.getString(idIdx);
                    String name = cursor.getString(nameIdx);
                    String mime = mimeIdx >= 0 ? cursor.getString(mimeIdx) : "";
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) continue;
                    if (TextUtils.isEmpty(name) || !name.toLowerCase(Locale.US).endsWith(".json")) continue;
                    if ("backup_info.json".equalsIgnoreCase(name)) continue;
                    long lastMod = modIdx >= 0 ? cursor.getLong(modIdx) : System.currentTimeMillis();
                    long size = sizeIdx >= 0 ? cursor.getLong(sizeIdx) : 0L;
                    try {
                        Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                        try (InputStream is = getContentResolver().openInputStream(fileUri)) {
                            if (is == null) continue;
                            String content = new String(readAllBytes(is), StandardCharsets.UTF_8);
                            JSONObject item = new JSONObject();
                            item.put("fileName", name);
                            item.put("lastModified", lastMod);
                            item.put("size", size);
                            item.put("content", content);
                            item.put("legacy", isLegacy);
                            outArr.put(item);
                            count++;
                        }
                    } catch (Exception ignored) {
                        // Skip unreadable file safely
                    }
                }
            } catch (Exception ignored) {
                return count;
            } finally {
                if (cursor != null) {
                    try {
                        cursor.close();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }
            return count;
        }

        private int countFilesInSafDir(Uri treeUri, String dirDocId) {
            int count = 0;
            Cursor cursor = null;
            try {
                Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dirDocId);
                cursor = getContentResolver().query(
                    childrenUri,
                    new String[] { DocumentsContract.Document.COLUMN_MIME_TYPE },
                    null,
                    null,
                    null
                );
                if (cursor == null) return 0;
                int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                while (cursor.moveToNext()) {
                    String mime = mimeIdx >= 0 ? cursor.getString(mimeIdx) : "";
                    if (!DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        count++;
                    }
                }
            } catch (Exception ignored) {
                return count;
            } finally {
                if (cursor != null) {
                    try {
                        cursor.close();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }
            return count;
        }

        @JavascriptInterface
        public boolean deleteSafBackupFile(String fileName) {
            try {
                String safeName = sanitizeFileName(fileName, "");
                if (safeName.isEmpty()) return false;
                JSONObject status = evaluateSafFolderStatus(false);
                if (!status.optBoolean("linked", false)) return false;
                Uri treeUri = Uri.parse(status.optString("treeUri", ""));
                String dbDocId = resolveBackupDatabaseDocId(treeUri, status.optString("folderName", ""), false);
                if (TextUtils.isEmpty(dbDocId)) return false;
                String targetId = findChildDocId(treeUri, dbDocId, safeName, false);
                if (TextUtils.isEmpty(targetId)) return false;
                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, targetId);
                return DocumentsContract.deleteDocument(getContentResolver(), docUri);
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String saveBlobToSafImage(String base64Data, String fileName, String mimeType) {
            try {
                JSONObject status = evaluateSafFolderStatus(false);
                if (!status.optBoolean("linked", false)) {
                    return "ERR:UNLINKED";
                }
                String safeName = sanitizeFileName(fileName, "invoice_" + System.currentTimeMillis() + ".jpg");
                String resolvedMime = inferMimeType(safeName, mimeType);
                Uri treeUri = Uri.parse(status.optString("treeUri", ""));
                String imgDocId = resolveBackupImagesDocId(treeUri, status.optString("folderName", ""), true);
                if (TextUtils.isEmpty(imgDocId)) {
                    return "ERR:Không thể tạo thư mục ảnh sao lưu.";
                }
                String existingId = findChildDocId(treeUri, imgDocId, safeName, false);
                if (!TextUtils.isEmpty(existingId)) {
                    return "OK:EXISTS";
                }
                byte[] bytes = decodeBase64Payload(base64Data);
                Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, imgDocId);
                Uri docUri = DocumentsContract.createDocument(getContentResolver(), parentUri, resolvedMime, safeName);
                if (docUri == null) {
                    return "ERR:Không thể tạo tệp ảnh.";
                }
                try (OutputStream os = getContentResolver().openOutputStream(docUri, "wt")) {
                    if (os == null) return "ERR:Không mở được luồng ghi ảnh.";
                    os.write(bytes);
                    os.flush();
                }
                return "OK:" + safeName;
            } catch (Exception ex) {
                return "ERR:" + (ex.getMessage() != null ? ex.getMessage() : "Không thể ghi ảnh SAF.");
            }
        }

        @JavascriptInterface
        public boolean hasStoragePermission() {
            return hasLegacyStoragePermission();
        }

        @JavascriptInterface
        public boolean requestStoragePermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                return openSafDirectoryPicker();
            }
            if (hasLegacyStoragePermission()) {
                return true;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[] {
                            Manifest.permission.WRITE_EXTERNAL_STORAGE,
                            Manifest.permission.READ_EXTERNAL_STORAGE,
                        },
                        REQ_STORAGE_PERMISSION
                    );
                }
            });
            return false;
        }

        @JavascriptInterface
        public void openAppSettings() {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", getPackageName(), null));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {
                // Ignore if device has restricted settings handler
            }
        }

        @JavascriptInterface
        public String saveFileToDevice(
            String base64Data,
            String fileName,
            String mimeType,
            String subfolder
        ) {
            try {
                String safeName = sanitizeFileName(
                    fileName,
                    "esmartpos_" + System.currentTimeMillis() + ".bin"
                );
                String resolvedMime = inferMimeType(safeName, mimeType);
                boolean isImage = resolvedMime.startsWith("image/");
                String defaultSub = isImage ? "E-SMART_POS" : "E-SMART_POS/Backup";
                String safeSub = sanitizeSubfolder(subfolder, defaultSub);
                byte[] bytes = decodeBase64Payload(base64Data);
                if (bytes.length == 0) {
                    return "ERR:Dữ liệu tệp rỗng.";
                }

                if (!hasLegacyStoragePermission()) {
                    requestStoragePermission();
                    return "PERMISSION_REQUIRED";
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    String rootDir = isImage
                        ? Environment.DIRECTORY_PICTURES
                        : Environment.DIRECTORY_DOWNLOADS;
                    String relativePath = rootDir + "/" + safeSub;
                    Uri collection = isImage
                        ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                        : MediaStore.Downloads.EXTERNAL_CONTENT_URI;

                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, resolvedMime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri itemUri = null;
                    try {
                        itemUri = resolver.insert(collection, values);
                        if (itemUri != null) {
                            try (OutputStream os = resolver.openOutputStream(itemUri)) {
                                if (os == null) {
                                    throw new IllegalStateException("Không mở được luồng ghi MediaStore.");
                                }
                                os.write(bytes);
                                os.flush();
                            }
                            values.clear();
                            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                            resolver.update(itemUri, values, null, null);
                            return "OK:" + relativePath + "/" + safeName;
                        }
                    } catch (Exception mediaStoreErr) {
                        if (itemUri != null) {
                            try {
                                resolver.delete(itemUri, null, null);
                            } catch (Exception ignored) {
                                // Ignore cleanup error
                            }
                        }
                        // Fallback to app-specific external Downloads/Pictures directory if OEM MediaStore rejects MIME
                        File appBase = getExternalFilesDir(rootDir);
                        if (appBase != null) {
                            File outDir = new File(appBase, safeSub);
                            if (!outDir.exists() && !outDir.mkdirs()) {
                                return "ERR:" + mediaStoreErr.getMessage();
                            }
                            File outFile = new File(outDir, safeName);
                            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                                fos.write(bytes);
                                fos.flush();
                            }
                            return "OK:" + outFile.getAbsolutePath();
                        }
                        return "ERR:" + mediaStoreErr.getMessage();
                    }
                }

                // Android 6–9 (API 22–28): Legacy public Downloads / Pictures directory
                File publicRoot = Environment.getExternalStoragePublicDirectory(
                    isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS
                );
                File targetDir = new File(publicRoot, safeSub);
                if (!targetDir.exists() && !targetDir.mkdirs()) {
                    return "ERR:Không thể tạo thư mục lưu trữ trên thiết bị.";
                }
                File targetFile = new File(targetDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(targetFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                MediaScannerConnection.scanFile(
                    MainActivity.this,
                    new String[] { targetFile.getAbsolutePath() },
                    new String[] { resolvedMime },
                    null
                );
                return "OK:" + targetFile.getAbsolutePath();
            } catch (Exception e) {
                String msg = e.getMessage();
                return "ERR:" + (msg != null && !msg.trim().isEmpty() ? msg : "Không thể ghi tệp xuống thiết bị.");
            }
        }

        @JavascriptInterface
        public String savePngToDevice(String base64Data, String fileName) {
            String safeName = sanitizeFileName(fileName, "hoa-don.png");
            String mime = inferMimeType(safeName, null);
            String sub = safeName.toLowerCase(Locale.US).endsWith(".json")
                ? "E-SMART_POS/Backup"
                : "E-SMART_POS";
            return saveFileToDevice(base64Data, safeName, mime, sub);
        }

        @JavascriptInterface
        public boolean savePngBase64(String base64Data, String fileName) {
            String result = savePngToDevice(base64Data, fileName);
            return result != null && result.startsWith("OK:");
        }

        @JavascriptInterface
        public String shareFileWithStatus(
            String base64Data,
            String fileName,
            String mimeType,
            String channel,
            String title,
            String text
        ) {
            try {
                String safeName = sanitizeFileName(
                    fileName,
                    "esmartpos_" + System.currentTimeMillis() + ".png"
                );
                String resolvedMime = inferMimeType(safeName, mimeType);
                byte[] bytes = decodeBase64Payload(base64Data);
                if (bytes.length == 0) {
                    return "ERR:Dữ liệu chia sẻ rỗng.";
                }

                File sharedDir = new File(getCacheDir(), "shared");
                if (!sharedDir.exists() && !sharedDir.mkdirs()) {
                    return "ERR:Không thể tạo thư mục bộ nhớ đệm để chia sẻ.";
                }

                // Prune temporary shared files older than 1 hour
                long cutoff = System.currentTimeMillis() - (60L * 60L * 1000L);
                File[] existing = sharedDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        if (f.isFile() && f.lastModified() < cutoff) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }

                File outFile = new File(sharedDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                String authority = getPackageName() + ".fileprovider";
                Uri contentUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    authority,
                    outFile
                );

                Intent baseIntent = new Intent(Intent.ACTION_SEND);
                baseIntent.setType(resolvedMime);
                baseIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                if (!TextUtils.isEmpty(title)) {
                    baseIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                }
                if (!TextUtils.isEmpty(text)) {
                    baseIntent.putExtra(Intent.EXTRA_TEXT, text);
                }
                baseIntent.setClipData(ClipData.newRawUri(safeName, contentUri));
                baseIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                PackageManager pm = getPackageManager();
                List<ResolveInfo> resolvers = pm.queryIntentActivities(
                    baseIntent,
                    PackageManager.MATCH_DEFAULT_ONLY
                );

                for (ResolveInfo info : resolvers) {
                    if (info.activityInfo != null && !TextUtils.isEmpty(info.activityInfo.packageName)) {
                        grantUriPermission(
                            info.activityInfo.packageName,
                            contentUri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                        );
                    }
                }

                // Prefer direct Zalo launch if user pressed Zalo and Zalo supports ACTION_SEND
                if ("zalo".equalsIgnoreCase(channel)) {
                    boolean zaloSupported = false;
                    for (ResolveInfo info : resolvers) {
                        if (info.activityInfo != null
                            && "com.zing.zalo".equals(info.activityInfo.packageName)) {
                            zaloSupported = true;
                            break;
                        }
                    }
                    if (zaloSupported) {
                        try {
                            Intent zaloIntent = new Intent(baseIntent);
                            zaloIntent.setPackage("com.zing.zalo");
                            zaloIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            grantUriPermission(
                                "com.zing.zalo",
                                contentUri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION
                            );
                            startActivity(zaloIntent);
                            return "OK";
                        } catch (Exception ignored) {
                            // Fall back to system chooser if direct Zalo launch fails
                        }
                    }
                }

                if (resolvers.isEmpty()) {
                    return "ERR:Thiết bị chưa có ứng dụng hỗ trợ mở hoặc chia sẻ loại tệp này.";
                }

                String chooserTitle = !TextUtils.isEmpty(title) ? title : "Chia sẻ qua";
                Intent chooser = Intent.createChooser(baseIntent, chooserTitle);
                chooser.setClipData(ClipData.newRawUri(safeName, contentUri));
                chooser.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                );
                startActivity(chooser);
                return "OK";
            } catch (Exception e) {
                String msg = e.getMessage();
                return "ERR:" + (msg != null && !msg.trim().isEmpty() ? msg : "Không thể mở trình chia sẻ Android.");
            }
        }

        @JavascriptInterface
        public boolean sharePngBase64(
            String base64Data,
            String fileName,
            String channel,
            String title,
            String text
        ) {
            String mime = inferMimeType(
                sanitizeFileName(fileName, "share.png"),
                null
            );
            String result = shareFileWithStatus(
                base64Data,
                fileName,
                mime,
                channel,
                title,
                text
            );
            return "OK".equals(result);
        }

        @JavascriptInterface
        public boolean deleteSafImage(String fileNameOrUri) {
            try {
                if (TextUtils.isEmpty(fileNameOrUri)) return false;
                String safeName = sanitizeFileName(fileNameOrUri, "");
                if (safeName.isEmpty()) return false;
                boolean deletedAny = false;

                // 1. Delete from linked SAF E-SMART_POS/Backup/Images if granted
                try {
                    JSONObject status = evaluateSafFolderStatus(false);
                    if (status.optBoolean("linked", false)) {
                        Uri treeUri = Uri.parse(status.optString("treeUri", ""));
                        String imgDocId = resolveBackupImagesDocId(treeUri, status.optString("folderName", ""), false);
                        if (!TextUtils.isEmpty(imgDocId)) {
                            String targetId = findChildDocId(treeUri, imgDocId, safeName, false);
                            if (!TextUtils.isEmpty(targetId)) {
                                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, targetId);
                                if (DocumentsContract.deleteDocument(getContentResolver(), docUri)) {
                                    deletedAny = true;
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                    // Continue legacy Pictures cleanup
                }

                // 2. Also remove copy in Pictures/E-SMART_POS if present
                File picturesDir = Environment.getExternalStoragePublicDirectory(
                    Environment.DIRECTORY_PICTURES
                );
                File candidate = new File(new File(picturesDir, "E-SMART_POS/Images"), safeName);
                if (candidate.exists() && candidate.isFile() && candidate.delete()) {
                    deletedAny = true;
                }
                File legacyCandidate = new File(new File(picturesDir, "E-SMART_POS"), safeName);
                if (legacyCandidate.exists() && legacyCandidate.isFile() && legacyCandidate.delete()) {
                    deletedAny = true;
                }
                return deletedAny;
            } catch (Exception ignored) {
                return false;
            }
        }

        private void emitApkProgress(
            final int percent,
            final long loadedBytes,
            final long totalBytes,
            final String status,
            final String message,
            final String savedFileName
        ) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (getBridge() == null || getBridge().getWebView() == null) return;
                    String js =
                        "window.__esmartApkDownloadProgress && window.__esmartApkDownloadProgress("
                            + percent + ","
                            + loadedBytes + ","
                            + totalBytes + ","
                            + JSONObject.quote(status != null ? status : "") + ","
                            + JSONObject.quote(message != null ? message : "") + ","
                            + JSONObject.quote(savedFileName != null ? savedFileName : "")
                            + ");";
                    getBridge().getWebView().evaluateJavascript(js, null);
                }
            });
        }

        @JavascriptInterface
        public String getSafeAreaInsets() {
            return buildSafeAreaJson().toString();
        }

        @JavascriptInterface
        public String getInstalledAppVersionInfo() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                long vc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode()
                    : (long) info.versionCode;
                JSONObject json = new JSONObject();
                json.put("versionName", info.versionName != null ? info.versionName : "");
                json.put("versionCode", vc);
                return json.toString();
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean canRequestPackageInstalls() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                return true;
            }
            try {
                return getPackageManager().canRequestPackageInstalls();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void openInstallUnknownAppsSettings() {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } else {
                    openAppSettings();
                }
            } catch (Exception ignored) {
                openAppSettings();
            }
        }

        @JavascriptInterface
        public void cancelApkDownload() {
            apkDownloadCancelled = true;
        }

        @JavascriptInterface
        public String startApkDownload(final String downloadUrl, final String fileName) {
            if (TextUtils.isEmpty(downloadUrl) || !downloadUrl.trim().toLowerCase(Locale.US).startsWith("https://")) {
                return "ERR:Đường dẫn tải APK phải sử dụng HTTPS hợp lệ.";
            }
            if (apkDownloadInProgress) {
                return "ERR:Đang có tiến trình tải APK khác.";
            }
            final String safeName = sanitizeFileName(fileName, "e-smart-pos-release.apk");
            if (!safeName.toLowerCase(Locale.US).endsWith(".apk")) {
                return "ERR:Tên tệp cập nhật phải có phần mở rộng .apk.";
            }

            apkDownloadCancelled = false;
            apkDownloadInProgress = true;

            new Thread(new Runnable() {
                @Override
                public void run() {
                    HttpURLConnection conn = null;
                    File tempFile = null;
                    try {
                        emitApkProgress(0, 0L, 0L, "downloading", "Đang kết nối tới GitHub Releases...", "");
                        String currentUrl = downloadUrl.trim();
                        int redirects = 0;

                        while (true) {
                            URL url = new URL(currentUrl);
                            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                                throw new IllegalStateException("Chuyển hướng không dùng HTTPS an toàn.");
                            }
                            conn = (HttpURLConnection) url.openConnection();
                            conn.setInstanceFollowRedirects(false);
                            conn.setConnectTimeout(15000);
                            conn.setReadTimeout(60000);
                            conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*");
                            conn.setRequestProperty("User-Agent", "E-SMART-POS-Android-Updater");

                            int code = conn.getResponseCode();
                            if (code == HttpURLConnection.HTTP_MOVED_TEMP
                                || code == HttpURLConnection.HTTP_MOVED_PERM
                                || code == HttpURLConnection.HTTP_SEE_OTHER
                                || code == 307
                                || code == 308) {
                                String location = conn.getHeaderField("Location");
                                conn.disconnect();
                                conn = null;
                                if (TextUtils.isEmpty(location) || redirects >= 6) {
                                    throw new IllegalStateException("Quá nhiều chuyển hướng khi tải APK.");
                                }
                                currentUrl = new URL(url, location).toString();
                                redirects++;
                                continue;
                            }
                            if (code < 200 || code >= 300) {
                                throw new IllegalStateException("Máy chủ trả về mã lỗi HTTP " + code + ".");
                            }
                            break;
                        }

                        long totalBytes = conn.getContentLengthLong();
                        File updatesDir = new File(getCacheDir(), "apk-updates");
                        if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                            throw new IllegalStateException("Không thể tạo thư mục lưu APK tạm thời.");
                        }

                        File finalFile = new File(updatesDir, safeName);
                        tempFile = new File(updatesDir, safeName + ".part");
                        if (tempFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            tempFile.delete();
                        }

                        byte[] buffer = new byte[16384];
                        long loaded = 0L;
                        long lastEmitTime = 0L;
                        int lastPercent = -1;

                        try (InputStream in = new BufferedInputStream(conn.getInputStream());
                             FileOutputStream out = new FileOutputStream(tempFile)) {
                            int read;
                            while ((read = in.read(buffer)) != -1) {
                                if (apkDownloadCancelled) {
                                    throw new InterruptedException("CANCELLED");
                                }
                                out.write(buffer, 0, read);
                                loaded += read;
                                int pct = totalBytes > 0
                                    ? (int) Math.min(99L, (loaded * 100L) / totalBytes)
                                    : 0;
                                long now = System.currentTimeMillis();
                                if (pct != lastPercent || now - lastEmitTime >= 150L) {
                                    lastPercent = pct;
                                    lastEmitTime = now;
                                    emitApkProgress(pct, loaded, totalBytes, "downloading", "Đang tải " + safeName + "...", "");
                                }
                            }
                            out.flush();
                        }

                        if (loaded < 100 * 1024L) {
                            throw new IllegalStateException("Tệp APK tải về quá nhỏ hoặc không hợp lệ.");
                        }

                        byte[] magic = new byte[4];
                        try (FileInputStream fis = new FileInputStream(tempFile)) {
                            int n = fis.read(magic);
                            if (n < 4 || magic[0] != 0x50 || magic[1] != 0x4B || magic[2] != 0x03 || magic[3] != 0x04) {
                                throw new IllegalStateException("Dữ liệu tải về không phải gói APK hợp lệ (sai header ZIP/APK).");
                            }
                        }

                        if (finalFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            finalFile.delete();
                        }
                        if (!tempFile.renameTo(finalFile)) {
                            throw new IllegalStateException("Không thể hoàn tất lưu tệp APK đã tải.");
                        }

                        emitApkProgress(100, loaded, totalBytes > 0 ? totalBytes : loaded, "completed", "Đã tải xong " + safeName + ". Nhấn cài đặt để tiếp tục.", safeName);
                    } catch (InterruptedException cancelledEx) {
                        if (tempFile != null && tempFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            tempFile.delete();
                        }
                        emitApkProgress(0, 0L, 0L, "cancelled", "Đã hủy tải bản cập nhật.", "");
                    } catch (Exception ex) {
                        if (tempFile != null && tempFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            tempFile.delete();
                        }
                        String msg = ex.getMessage();
                        emitApkProgress(
                            0,
                            0L,
                            0L,
                            "error",
                            msg != null && !msg.trim().isEmpty() ? msg : "Không thể tải APK từ GitHub Releases.",
                            ""
                        );
                    } finally {
                        if (conn != null) {
                            conn.disconnect();
                        }
                        apkDownloadInProgress = false;
                    }
                }
            }).start();

            return "STARTED";
        }

        @JavascriptInterface
        public String installDownloadedApk(String fileName) {
            try {
                if (!canRequestPackageInstalls()) {
                    return "INSTALL_PERMISSION_REQUIRED";
                }
                String safeName = sanitizeFileName(fileName, "");
                if (safeName.isEmpty() || !safeName.toLowerCase(Locale.US).endsWith(".apk")) {
                    return "ERR:Tên tệp APK không hợp lệ.";
                }
                File updatesDir = new File(getCacheDir(), "apk-updates");
                File apkFile = new File(updatesDir, safeName);
                String canonicalDir = updatesDir.getCanonicalPath() + File.separator;
                if (!apkFile.getCanonicalPath().startsWith(canonicalDir) || !apkFile.exists() || apkFile.length() == 0L) {
                    return "ERR:Không tìm thấy tệp APK đã tải. Vui lòng tải lại.";
                }

                String authority = getPackageName() + ".fileprovider";
                Uri apkUri = FileProvider.getUriForFile(MainActivity.this, authority, apkFile);
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                );
                startActivity(installIntent);
                return "OK";
            } catch (Exception e) {
                String msg = e.getMessage();
                return "ERR:" + (msg != null && !msg.trim().isEmpty() ? msg : "Không thể mở trình cài đặt APK.");
            }
        }

        @JavascriptInterface
        public String startGoogleDriveOAuth(String nonce) {
            try {
                final String safeNonce = nonce == null ? "" : nonce.trim();
                if (!safeNonce.matches("[a-zA-Z0-9_-]{16,128}")) {
                    return "ERR:Mã xác thực phiên OAuth không hợp lệ.";
                }

                stopOAuthLoopbackServer();

                synchronized (oauthLock) {
                    oauthActiveNonce = safeNonce;
                    oauthCompleted = false;
                    oauthInProgress = true;
                    oauthLaunchedAtMs = System.currentTimeMillis();
                    oauthServerSocket = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
                    oauthServerRunning = true;
                }

                final int localPort = oauthServerSocket.getLocalPort();
                final ServerSocket activeSocket = oauthServerSocket;

                Thread serverThread = new Thread(new Runnable() {
                    @Override
                    public void run() {
                        long startedAt = System.currentTimeMillis();
                        try {
                            activeSocket.setSoTimeout(300000);
                            while (oauthServerRunning && !oauthCompleted && (System.currentTimeMillis() - startedAt < 300000L)) {
                                final Socket client = activeSocket.accept();
                                new Thread(new Runnable() {
                                    @Override
                                    public void run() {
                                        serveOAuthLoopbackClient(client, safeNonce);
                                    }
                                }).start();
                            }
                        } catch (Exception ignored) {
                            // Server closed cleanly on completion, cancel, or timeout
                        }
                    }
                });
                serverThread.setDaemon(true);
                serverThread.start();

                final String authUrl =
                    "http://localhost:" + localPort + "/?esmart_apk_oauth=1&nonce=" + Uri.encode(safeNonce);

                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl));
                            Bundle customTabsExtras = new Bundle();
                            customTabsExtras.putBinder("android.support.customtabs.extra.SESSION", null);
                            intent.putExtras(customTabsExtras);
                            intent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#008080"));
                            intent.putExtra("android.support.customtabs.extra.ENABLE_URLBAR_HIDING", true);
                            intent.addFlags(Intent.FLAG_ACTIVITY_NO_HISTORY);

                            PackageManager pm = getPackageManager();
                            Intent chromeTest = new Intent(intent);
                            chromeTest.setPackage("com.android.chrome");
                            if (pm != null && chromeTest.resolveActivity(pm) != null) {
                                intent.setPackage("com.android.chrome");
                            }
                            startActivity(intent);
                        } catch (Exception launchEx) {
                            stopOAuthLoopbackServer();
                            oauthInProgress = false;
                            try {
                                JSONObject errObj = new JSONObject();
                                errObj.put("ok", false);
                                errObj.put("nonce", safeNonce);
                                errObj.put("error", "Không thể mở trình duyệt Chrome để đăng nhập Google Drive.");
                                emitGoogleOAuthResultToWebView(errObj.toString());
                            } catch (Exception ignored) {
                                // Ignore JSON error
                            }
                        }
                    }
                });

                return "STARTED";
            } catch (Exception ex) {
                stopOAuthLoopbackServer();
                oauthInProgress = false;
                String msg = ex.getMessage();
                return "ERR:" + (msg != null && !msg.trim().isEmpty() ? msg : "Không thể khởi chạy đăng nhập Google Drive.");
            }
        }

        @JavascriptInterface
        public void cancelGoogleDriveOAuth() {
            cancelPendingOAuthSession(false);
        }
    }

    private void emitGoogleOAuthResultToWebView(final String payloadJson) {
        if (TextUtils.isEmpty(payloadJson)) return;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                String quotedPayload = JSONObject.quote(payloadJson);
                String js =
                    "(function(){try{var p=JSON.parse(" + quotedPayload + ");"
                        + "if(typeof window.__esmartGoogleOAuthResult==='function'){window.__esmartGoogleOAuthResult(p);}"
                        + "window.dispatchEvent(new CustomEvent('esmart-google-oauth-result',{detail:p}));"
                        + "}catch(e){}})();";
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void cancelPendingOAuthSession(boolean emitCancelledToJs) {
        String nonceSnapshot;
        synchronized (oauthLock) {
            nonceSnapshot = oauthActiveNonce;
            oauthInProgress = false;
            oauthCompleted = true;
            oauthActiveNonce = "";
        }
        stopOAuthLoopbackServer();
        if (emitCancelledToJs && !TextUtils.isEmpty(nonceSnapshot)) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("ok", false);
                obj.put("cancelled", true);
                obj.put("nonce", nonceSnapshot);
                emitGoogleOAuthResultToWebView(obj.toString());
            } catch (Exception ignored) {
                // Ignore JSON error
            }
        }
    }

    private void stopOAuthLoopbackServer() {
        synchronized (oauthLock) {
            oauthServerRunning = false;
            if (oauthServerSocket != null) {
                try {
                    oauthServerSocket.close();
                } catch (Exception ignored) {
                    // Ignore close error
                }
                oauthServerSocket = null;
            }
        }
    }

    private void bringMainActivityToFront() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent bringIntent = new Intent(MainActivity.this, MainActivity.class);
                    bringIntent.addFlags(
                        Intent.FLAG_ACTIVITY_CLEAR_TOP
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP
                            | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                            | Intent.FLAG_ACTIVITY_NEW_TASK
                    );
                    startActivity(bringIntent);
                } catch (Exception ignored) {
                    // Fallback relies on deep-link intent
                }
            }
        });
    }

    private static String guessLoopbackContentType(String relPath) {
        String lower = relPath.toLowerCase(Locale.US);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void writeHttpResponse(
        OutputStream out,
        int statusCode,
        String statusText,
        String contentType,
        byte[] bodyBytes
    ) throws Exception {
        byte[] safeBody = bodyBytes != null ? bodyBytes : new byte[0];
        StringBuilder headers = new StringBuilder();
        headers.append("HTTP/1.1 ").append(statusCode).append(' ').append(statusText).append("\r\n");
        headers.append("Content-Type: ").append(contentType).append("\r\n");
        headers.append("Content-Length: ").append(safeBody.length).append("\r\n");
        headers.append("Cache-Control: no-store\r\n");
        headers.append("Connection: close\r\n\r\n");
        out.write(headers.toString().getBytes(StandardCharsets.US_ASCII));
        if (safeBody.length > 0) {
            out.write(safeBody);
        }
        out.flush();
    }

    private void serveOAuthLoopbackClient(Socket client, String expectedNonce) {
        try (Socket socket = client;
             BufferedInputStream in = new BufferedInputStream(socket.getInputStream());
             OutputStream out = socket.getOutputStream()) {
            socket.setSoTimeout(10000);

            // Read HTTP headers byte-by-byte until CRLFCRLF (capped at 16 KB)
            ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
            int matched = 0;
            int b;
            while ((b = in.read()) != -1) {
                headerBuf.write(b);
                if (headerBuf.size() > 16384) {
                    writeHttpResponse(out, 431, "Headers Too Large", "text/plain; charset=utf-8", new byte[0]);
                    return;
                }
                if ((matched == 0 || matched == 2) && b == '\r') matched++;
                else if ((matched == 1 || matched == 3) && b == '\n') matched++;
                else if (b == '\r') matched = 1;
                else matched = 0;
                if (matched == 4) break;
            }

            String headerStr = new String(headerBuf.toByteArray(), StandardCharsets.US_ASCII);
            String[] lines = headerStr.split("\r\n");
            if (lines.length == 0) return;

            String[] reqParts = lines[0].split(" ");
            if (reqParts.length < 2) return;
            String method = reqParts[0].toUpperCase(Locale.US);
            String rawTarget = reqParts[1];

            int contentLength = 0;
            String hostHeader = "";
            for (int i = 1; i < lines.length; i++) {
                String line = lines[i];
                int colonIdx = line.indexOf(':');
                if (colonIdx <= 0) continue;
                String name = line.substring(0, colonIdx).trim().toLowerCase(Locale.US);
                String value = line.substring(colonIdx + 1).trim();
                if ("content-length".equals(name)) {
                    try {
                        contentLength = Integer.parseInt(value);
                    } catch (NumberFormatException ignored) {
                        contentLength = -1;
                    }
                } else if ("host".equals(name)) {
                    hostHeader = value.toLowerCase(Locale.US);
                }
            }

            if (!TextUtils.isEmpty(hostHeader)
                && !hostHeader.startsWith("localhost:")
                && !hostHeader.startsWith("127.0.0.1:")
                && !"localhost".equals(hostHeader)
                && !"127.0.0.1".equals(hostHeader)) {
                writeHttpResponse(out, 403, "Forbidden", "text/plain; charset=utf-8", "Forbidden".getBytes(StandardCharsets.UTF_8));
                return;
            }

            String pathOnly = rawTarget;
            int qIdx = pathOnly.indexOf('?');
            if (qIdx >= 0) {
                pathOnly = pathOnly.substring(0, qIdx);
            }

            if ("POST".equals(method) && "/oauth-callback".equals(pathOnly)) {
                if (contentLength <= 0 || contentLength > 65536) {
                    writeHttpResponse(out, 400, "Bad Request", "application/json; charset=utf-8", "{\"ok\":false}".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                byte[] bodyBytes = new byte[contentLength];
                int readTotal = 0;
                while (readTotal < contentLength) {
                    int n = in.read(bodyBytes, readTotal, contentLength - readTotal);
                    if (n == -1) break;
                    readTotal += n;
                }
                String bodyText = new String(bodyBytes, 0, readTotal, StandardCharsets.UTF_8);
                JSONObject json = new JSONObject(bodyText);
                String bodyNonce = json.optString("nonce", "");
                if (!expectedNonce.equals(bodyNonce)) {
                    writeHttpResponse(out, 403, "Invalid Nonce", "application/json; charset=utf-8", "{\"ok\":false}".getBytes(StandardCharsets.UTF_8));
                    return;
                }

                writeHttpResponse(out, 200, "OK", "application/json; charset=utf-8", "{\"received\":true}".getBytes(StandardCharsets.UTF_8));

                synchronized (oauthLock) {
                    oauthCompleted = true;
                    oauthInProgress = false;
                    oauthActiveNonce = "";
                }
                emitGoogleOAuthResultToWebView(json.toString());
                bringMainActivityToFront();
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Thread.sleep(600);
                        } catch (InterruptedException ignored) {
                            // Ignore sleep interruption
                        }
                        stopOAuthLoopbackServer();
                    }
                }).start();
                return;
            }

            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                writeHttpResponse(out, 405, "Method Not Allowed", "text/plain; charset=utf-8", new byte[0]);
                return;
            }

            String relPath = pathOnly.startsWith("/") ? pathOnly.substring(1) : pathOnly;
            if (relPath.isEmpty()) {
                relPath = "index.html";
            }
            if (relPath.contains("..") || relPath.contains("\\") || relPath.contains("\0") || relPath.startsWith("/")) {
                writeHttpResponse(out, 403, "Forbidden", "text/plain; charset=utf-8", new byte[0]);
                return;
            }

            byte[] assetBytes = null;
            String servedPath = relPath;
            try (InputStream assetIn = getAssets().open("public/" + relPath)) {
                assetBytes = readAllBytes(assetIn);
            } catch (Exception notFoundEx) {
                if (!relPath.contains(".")) {
                    try (InputStream indexIn = getAssets().open("public/index.html")) {
                        assetBytes = readAllBytes(indexIn);
                        servedPath = "index.html";
                    } catch (Exception ignored) {
                        assetBytes = null;
                    }
                }
            }

            if (assetBytes == null) {
                writeHttpResponse(out, 404, "Not Found", "text/plain; charset=utf-8", "Not Found".getBytes(StandardCharsets.UTF_8));
                return;
            }

            writeHttpResponse(
                out,
                200,
                "OK",
                guessLoopbackContentType(servedPath),
                "HEAD".equals(method) ? new byte[0] : assetBytes
            );
        } catch (Exception ignored) {
            // Ignore transient browser socket disconnects
        }
    }
}
