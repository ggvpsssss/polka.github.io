package ru.polka.app;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * «Полка» — приложение на WebView.
 *
 * Файлы интерфейса лежат в assets и отдаются по адресу https://polka.local/.
 * Настоящий https-origin нужен, чтобы работали localStorage и обычные веб-API.
 */
public class MainActivity extends Activity {

    private static final String ORIGIN = "https://polka.local";
    private static final int REQ_IMPORT = 1001;

    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (u == null) return null;
                String host = u.getHost();
                String scheme = u.getScheme();
                if ("https".equals(scheme) && "polka.local".equals(host)) {
                    return serveAsset(u.getPath());
                }
                return null;
            }
        });

        web.addJavascriptInterface(new Bridge(), "PolkaNative");
        setContentView(web);

        if (saved == null) {
            web.loadUrl(ORIGIN + "/index.html");
        } else {
            web.restoreState(saved);
        }
    }

    /* ---------- файлы приложения из assets ---------- */

    private WebResourceResponse serveAsset(String path) {
        String name = (path == null || path.isEmpty() || "/".equals(path)) ? "index.html" : path;
        if (name.startsWith("/")) name = name.substring(1);
        if (name.contains("..")) return null;
        try {
            InputStream in = getAssets().open(name);
            String type = mimeOf(name);
            String enc = isText(type) ? "utf-8" : null;
            return new WebResourceResponse(type, enc, 200, "OK", null, in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                    new ByteArrayInputStream("404".getBytes(StandardCharsets.UTF_8)));
        }
    }

    private static boolean isText(String mime) {
        return mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript");
    }

    private static String mimeOf(String name) {
        int dot = name.lastIndexOf('.');
        String ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : "";
        switch (ext) {
            case "html":
            case "htm": return "text/html";
            case "js": return "application/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "png": return "image/png";
            case "jpg":
            case "jpeg": return "image/jpeg";
            case "svg": return "image/svg+xml";
            case "ico": return "image/x-icon";
            default: return "application/octet-stream";
        }
    }

    /* ---------- копия данных: сохранить и загрузить ---------- */

    private class Bridge {
        @JavascriptInterface
        public void saveBackup(final String name, final String json) {
            final String msg = writeBackup(name, json);
            ui.post(new Runnable() {
                @Override public void run() {
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void pickBackup() {
            ui.post(new Runnable() {
                @Override public void run() {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.setType("*/*");
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    try {
                        startActivityForResult(Intent.createChooser(i, "Выберите файл копии"), REQ_IMPORT);
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "Не нашлось приложения для выбора файла", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }
    }

    private String writeBackup(String name, String json) {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
                cv.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                cv.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) throw new Exception("нет доступа к папке «Загрузки»");
                OutputStream out = getContentResolver().openOutputStream(uri);
                if (out == null) throw new Exception("не удалось открыть файл");
                try { out.write(bytes); } finally { out.close(); }
                cv.clear();
                cv.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(uri, cv, null, null);
                return "Копия сохранена в «Загрузки»: " + name;
            }
            File dir = getExternalFilesDir(null);
            if (dir == null) dir = getFilesDir();
            File f = new File(dir, name);
            FileOutputStream out = new FileOutputStream(f);
            try { out.write(bytes); } finally { out.close(); }
            return "Копия сохранена: " + f.getAbsolutePath();
        } catch (Exception e) {
            return "Не удалось сохранить копию: " + e.getMessage();
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != REQ_IMPORT || res != RESULT_OK || data == null || data.getData() == null) return;
        try {
            InputStream in = getContentResolver().openInputStream(data.getData());
            if (in == null) throw new Exception("пустой файл");
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int n;
            try {
                while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            } finally {
                in.close();
            }
            final String text = new String(bos.toByteArray(), StandardCharsets.UTF_8);
            final String js = "window.__polkaImport && window.__polkaImport(" + JSONObject.quote(text) + ");";
            ui.post(new Runnable() {
                @Override public void run() { web.evaluateJavascript(js, null); }
            });
        } catch (Exception e) {
            Toast.makeText(this, "Не удалось прочитать файл", Toast.LENGTH_SHORT).show();
        }
    }

    /* ---------- системная кнопка «назад» ---------- */

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.setVisibility(View.GONE);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
