package com.esmartpos.app;

import android.Manifest;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Base64;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private static final int REQ_STORAGE_PERMISSION = 4102;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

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
        public boolean hasStoragePermission() {
            // Android 10+ (API 29+) uses Scoped Storage / MediaStore without WRITE_EXTERNAL_STORAGE
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                return true;
            }
            return ContextCompat.checkSelfPermission(
                MainActivity.this,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public boolean requestStoragePermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                return true;
            }
            if (hasStoragePermission()) {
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

                if (!hasStoragePermission()) {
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
    }
}
