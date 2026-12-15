package com.qnsolv.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String APK_NAME = "update.apk";

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Only https:// URLs are allowed");
            return;
        }
        Thread worker = new Thread(
            () -> {
                HttpURLConnection connection = null;
                File partial = new File(getContext().getCacheDir(), APK_NAME + ".part");
                try {
                    connection = (HttpURLConnection) URI.create(url).toURL().openConnection();
                    connection.setConnectTimeout(15000);
                    connection.setReadTimeout(30000);
                    connection.setInstanceFollowRedirects(true);
                    int status = connection.getResponseCode();
                    if (status != HttpURLConnection.HTTP_OK) {
                        call.reject("Download failed with HTTP status " + status);
                        return;
                    }
                    long total = connection.getContentLengthLong();
                    File target = new File(getContext().getCacheDir(), APK_NAME);
                    long downloaded = 0;
                    int lastPercent = -1;
                    byte[] buffer = new byte[8192];
                    try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(partial)) {
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            out.write(buffer, 0, read);
                            downloaded += read;
                            if (total > 0) {
                                int percent = (int) Math.min(100, (downloaded * 100) / total);
                                if (percent != lastPercent) {
                                    lastPercent = percent;
                                    notifyListeners("downloadProgress", new JSObject().put("percent", percent));
                                }
                            }
                        }
                        out.flush();
                    }
                    if (target.exists() && !target.delete()) {
                        call.reject("Could not replace existing APK in cache");
                        return;
                    }
                    if (!partial.renameTo(target)) {
                        call.reject("Could not finalize downloaded APK");
                        return;
                    }
                    if (lastPercent != 100) {
                        notifyListeners("downloadProgress", new JSObject().put("percent", 100));
                    }
                    call.resolve(new JSObject().put("path", target.getAbsolutePath()));
                } catch (Exception e) {
                    call.reject("Download failed: " + e.getMessage(), e);
                } finally {
                    partial.delete();
                    if (connection != null) {
                        connection.disconnect();
                    }
                }
            },
            "AppUpdaterDownload"
        );
        worker.start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) {
            call.reject("Missing path");
            return;
        }
        File apk = new File(path);
        String canonicalApk;
        String canonicalCache;
        try {
            canonicalApk = apk.getCanonicalPath();
            canonicalCache = getContext().getCacheDir().getCanonicalPath();
        } catch (IOException e) {
            call.reject("Invalid path", e);
            return;
        }
        if (!canonicalApk.startsWith(canonicalCache + File.separator) || !apk.isFile()) {
            call.reject("Path must be an existing file inside the app cache directory");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settingsIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settingsIntent);
            call.reject("ENABLE_UNKNOWN_SOURCES");
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
