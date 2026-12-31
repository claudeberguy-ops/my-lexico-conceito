package com.berg.mylexico.conceito;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * My Lexico Conceito (paralelo ao app publicado; package proprio, base propria).
 *
 * Ponte JS principal: window.AndroidLexico, com respostas assincronas em
 * window.__lexicoNativeResult(id, ok, message). Pontes legadas AndroidTTS e
 * AndroidBridge continuam registradas para o app.js atual do conceito.
 *
 * Drive direto (OAuth PKCE, escopo drive.file): a arquitetura esta pronta,
 * mas NAO ha cliente OAuth Android registrado para
 * com.berg.mylexico.conceito. O cliente do app principal foi registrado
 * para com.berg.mylexico e nao funciona neste package. Enquanto
 * DRIVE_CLIENT_REGISTERED for false, os metodos drive*V9 retornam erro
 * acionavel (nunca fingem conectar). Para habilitar: criar no Google Cloud
 * um novo cliente OAuth do tipo Android para com.berg.mylexico.conceito +
 * SHA-1 da chave de assinatura, colocar o client ID em
 * DRIVE_ANDROID_CLIENT_ID, virar DRIVE_CLIENT_REGISTERED para true e
 * adicionar ao AndroidManifest o intent-filter com o esquema reverso do
 * novo client ID (com.googleusercontent.apps.<id>:/oauth2redirect).
 * Nenhum segredo/token e embutido no APK; o refresh token, quando existir,
 * fica cifrado com chave do AndroidKeyStore e fora de backup.
 */
public class MainActivity extends Activity {
    private static final String VERSION_NAME = "conceito-1.3";
    private static final int VERSION_CODE = 103;

    // Cliente OAuth Android do Conceito: ainda NAO registrado (ver acima).
    private static final String DRIVE_ANDROID_CLIENT_ID = "";
    private static final boolean DRIVE_CLIENT_REGISTERED = false;
    private static final String DRIVE_FOLDER_NAME = "My Lexico";
    // Nome proprio do Conceito (igual ao drive-config.js): nunca colidir com
    // o my-lexico-backup.json do app principal na mesma pasta.
    private static final String DRIVE_BACKUP_NAME = "my-lexico-conceito-backup.json";
    private static final String PREFS_NAME = "my-lexico-conceito-drive";
    private static final String KEYSTORE_ALIAS = "my-lexico-conceito-drive";

    private static final int REQ_FILE = 42;
    private static final int REQ_SAVE = 43;
    private static final int REQ_CREATE_DOC = 44;
    private static final int REQ_OPEN_BACKUP = 45;
    private static final int MAX_CONTENT = 30_000_000;

    private WebView web;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String ttsEngineUsed = "";
    private int ttsInitStatus = -999;
    private ValueCallback<Uri[]> fileCallback;
    private String pendingDocContent;
    private int pendingDocCallback = -1;
    private String[] pendingSave;
    private String sharedText = "";
    private String deepLink = "";
    private String driveAccessToken = "";
    private boolean pageLoaded = false;
    private final List<String> pendingScripts = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        initTts("com.google.android.tts", true);

        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);           // localStorage (base do conceito)
        s.setDatabaseEnabled(true);
        // Origem file:///android_asset/ mantida de proposito: e a origem da
        // base local do conceito-1.0; trocar de origem apagaria os dados de
        // quem ja instalou. Acesso a arquivo no minimo necessario:
        s.setAllowFileAccess(true);             // so para ler os assets locais
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSavePassword(false);
        s.setSaveFormData(false);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        Bridge bridge = new Bridge();
        web.addJavascriptInterface(bridge, "AndroidLexico");
        web.addJavascriptInterface(new LegacyTtsBridge(), "AndroidTTS");
        web.addJavascriptInterface(new LegacyFileBridge(), "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                for (String script : pendingScripts) view.evaluateJavascript(script, null);
                pendingScripts.clear();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setNegativeButton("Cancelar", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.setType("*/*");
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                if (params != null
                        && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, "Importar arquivo"), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(web);
        handleIntent(getIntent());
        if (savedInstanceState != null && web.restoreState(savedInstanceState) != null) {
            // estado restaurado (rotacao/processo recriado)
        } else {
            web.loadUrl("file:///android_asset/index.html");
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
    }

    /** Assets locais ficam na WebView; qualquer outra URL sai para o app certo. */
    private boolean handleNavigation(Uri uri) {
        if (uri == null) return true;
        String url = uri.toString();
        if (url.startsWith("file:///android_asset/")) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
        if ("https".equals(scheme) || "http".equals(scheme)
                || "mailto".equals(scheme) || "tel".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {}
        }
        return true;
    }

    private void runJs(String script) {
        runOnUiThread(() -> {
            if (web == null) return;
            if (!pageLoaded) { pendingScripts.add(script); return; }
            web.evaluateJavascript(script, null);
        });
    }

    private void nativeResult(int id, boolean ok, String message) {
        if (id < 0) return;
        runJs("window.__lexicoNativeResult && window.__lexicoNativeResult("
                + id + "," + ok + "," + JSONObject.quote(message == null ? "" : message) + ")");
    }

    /* ---------------- Intents: compartilhar, deep link, OAuth ---------------- */

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (text == null || text.trim().isEmpty())
                text = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (text != null && !text.trim().isEmpty()) {
                sharedText = text;
                runJs("window.handleSharedText && window.handleSharedText()");
            }
        }
        Uri data = intent.getData();
        if (data != null) {
            if ("oauth2redirect".equals(data.getHost())
                    && ("com.berg.mylexico.conceito".equals(data.getScheme())
                        || String.valueOf(data.getScheme())
                                .startsWith("com.googleusercontent.apps."))) {
                handleDriveRedirect(data);
            } else if ("my-lexico-conceito".equals(data.getScheme())) {
                deepLink = data.toString();
                runJs("window.__lexicoDeepLink && window.__lexicoDeepLink("
                        + JSONObject.quote(deepLink) + ")");
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    /* ---------------- TTS: Google preferido, fallback padrao ---------------- */

    private void initTts(final String engine, final boolean allowFallback) {
        TextToSpeech.OnInitListener listener = status -> {
            ttsInitStatus = status;
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true;
                ttsEngineUsed = engine == null ? "(padrao do aparelho)" : engine;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { notifyTtsDone(id); }
                    @Override public void onError(String id) { notifyTtsDone(id); }
                });
            } else if (allowFallback) {
                initTts(null, false);
            } else {
                ttsReady = false;
            }
        };
        try {
            tts = engine == null ? new TextToSpeech(this, listener)
                    : new TextToSpeech(this, listener, engine);
        } catch (Exception e) {
            if (allowFallback) initTts(null, false);
            else ttsReady = false;
        }
    }

    private void notifyTtsDone(String id) {
        if (id == null || !id.matches("-?\\d+")) return; // legado nao tem callback
        runJs("window.__lexicoTtsDone && window.__lexicoTtsDone(" + id + ")");
    }

    private void speakInternal(String utteranceId, String text, String lang,
                               double rate, String voiceName) {
        runOnUiThread(() -> {
            if (!ttsReady || text == null || text.trim().isEmpty()) {
                notifyTtsDone(utteranceId);
                return;
            }
            try {
                Locale loc = Locale.forLanguageTag(
                        (lang == null ? "en-US" : lang).replace('_', '-'));
                tts.setLanguage(loc);
                tts.setSpeechRate((float) Math.max(0.5, Math.min(2.0, rate)));
                tts.setPitch(1.0f);
                Voice chosen = pickVoice(loc, voiceName);
                if (chosen != null) tts.setVoice(chosen);
            } catch (Exception ignored) {}
            int result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, new Bundle(), utteranceId);
            if (result == TextToSpeech.ERROR) notifyTtsDone(utteranceId);
        });
    }

    private Voice pickVoice(Locale loc, String voiceName) {
        if (tts.getVoices() == null) return null;
        if (voiceName != null && !voiceName.isEmpty()) {
            for (Voice v : tts.getVoices()) {
                if (v.getName().equals(voiceName)) return v;
            }
        }
        Voice chosen = null;
        int best = -1;
        for (Voice v : tts.getVoices()) {
            String tag = v.getLocale() == null ? "" : v.getLocale().toLanguageTag();
            if (!tag.toLowerCase(Locale.US)
                    .startsWith(loc.getLanguage().toLowerCase(Locale.US))) continue;
            int score = v.getQuality() * 10
                    + (tag.equalsIgnoreCase(loc.toLanguageTag()) ? 40 : 0)
                    + (v.isNetworkConnectionRequired() ? 6 : 2)
                    - v.getLatency();
            String name = v.getName().toLowerCase(Locale.US);
            if (name.contains("google")) score += 50;
            if (name.contains("natural") || name.contains("neural")
                    || name.contains("premium")) score += 45;
            if (score > best) { best = score; chosen = v; }
        }
        return chosen;
    }

    /* ---------------- Ponte principal: window.AndroidLexico ---------------- */

    public class Bridge {
        @JavascriptInterface
        public void speak(final int id, final String text, final String lang) {
            speakInternal(String.valueOf(id), text, lang, 1.0, "");
        }

        @JavascriptInterface
        public void speakRate(final int id, final String text, final String lang,
                              final double rate, final String voiceName) {
            speakInternal(String.valueOf(id), text, lang, rate, voiceName);
        }

        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(() -> { if (tts != null) tts.stop(); });
        }

        @JavascriptInterface
        public void stop() { stopSpeak(); }

        @JavascriptInterface
        public String getVoices() {
            try {
                JSONArray arr = new JSONArray();
                if (ttsReady && tts.getVoices() != null) {
                    for (Voice v : tts.getVoices()) {
                        String tag = v.getLocale() == null ? "" : v.getLocale().toLanguageTag();
                        if (tag.startsWith("en") || tag.startsWith("ja")) {
                            JSONObject o = new JSONObject();
                            o.put("name", v.getName());
                            o.put("lang", tag);
                            o.put("quality", v.getQuality());
                            o.put("network", v.isNetworkConnectionRequired());
                            arr.put(o);
                        }
                    }
                }
                return arr.toString();
            } catch (Exception e) { return "[]"; }
        }

        /** Diagnostico basico de voz para a tela de configuracoes. */
        @JavascriptInterface
        public String getTtsDiagnostics() {
            try {
                JSONObject o = new JSONObject();
                o.put("ready", ttsReady);
                o.put("initStatus", ttsInitStatus);
                o.put("engine", ttsEngineUsed);
                o.put("googleEnginePreferred", true);
                int en = 0, ja = 0;
                JSONArray engines = new JSONArray();
                if (tts != null) {
                    try { o.put("defaultEngine", tts.getDefaultEngine()); }
                    catch (Exception ignored) {}
                    try {
                        for (TextToSpeech.EngineInfo e : tts.getEngines()) engines.put(e.name);
                    } catch (Exception ignored) {}
                    if (tts.getVoices() != null) {
                        for (Voice v : tts.getVoices()) {
                            String tag = v.getLocale() == null ? ""
                                    : v.getLocale().toLanguageTag();
                            if (tag.startsWith("en")) en++;
                            else if (tag.startsWith("ja")) ja++;
                        }
                    }
                }
                o.put("engines", engines);
                o.put("voicesEn", en);
                o.put("voicesJa", ja);
                return o.toString();
            } catch (Exception e) { return "{\"ready\":false}"; }
        }

        /** Versao instalada; checagem de atualizacao e manual, sem rede. */
        @JavascriptInterface
        public String getVersionInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("package", getPackageName());
                o.put("label", "My Lexico Conceito");
                o.put("versionName", VERSION_NAME);
                o.put("versionCode", VERSION_CODE);
                o.put("updateCheck", "manual");
                o.put("note", "Sem rede obrigatoria: compare versionCode com o "
                        + "do APK mais recente publicado pelo Berg.");
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public String getSharedText() {
            String value = sharedText == null ? "" : sharedText;
            sharedText = "";
            return value;
        }

        @JavascriptInterface
        public String getDeepLink() {
            String value = deepLink == null ? "" : deepLink;
            deepLink = "";
            return value;
        }

        /* ---- arquivos com callback __lexicoNativeResult(id, ok, msg) ---- */

        @JavascriptInterface
        public void saveTextFileV9(final int callback, final String name,
                                   final String content, final String mime) {
            if (!validContent(callback, content)) return;
            final String safeName = safeName(name);
            final String safeMime = mime == null || mime.isEmpty() ? "text/plain" : mime;
            new Thread(() -> {
                try {
                    writeToDownloads(safeName, content, safeMime);
                    nativeResult(callback, true, "Salvo em Downloads: " + safeName);
                } catch (Exception e) {
                    nativeResult(callback, false, errorMessage(e));
                }
            }).start();
        }

        @JavascriptInterface
        public void shareFileV9(final int callback, final String name,
                                final String content, final String mime) {
            if (!validContent(callback, content)) return;
            final String safeName = safeName(name);
            final String safeMime = mime == null || mime.isEmpty() ? "text/plain" : mime;
            new Thread(() -> {
                Uri uri = null;
                try { uri = writeToDownloads(safeName, content, safeMime); }
                catch (Exception ignored) {}
                final Uri shareUri = uri;
                runOnUiThread(() -> {
                    if (shareUri == null) {
                        nativeResult(callback, false, "Não consegui preparar o arquivo.");
                        return;
                    }
                    try {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType(safeMime);
                        send.putExtra(Intent.EXTRA_STREAM, shareUri);
                        send.putExtra(Intent.EXTRA_SUBJECT, safeName);
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(send, "Compartilhar " + safeName));
                        nativeResult(callback, true,
                                "Compartilhamento aberto; destino não confirmado.");
                    } catch (Exception e) {
                        nativeResult(callback, false, errorMessage(e));
                    }
                });
            }).start();
        }

        /** Drive MANUAL via SAF: o usuario escolhe Drive/pasta no seletor. */
        @JavascriptInterface
        public void saveDocumentV9(final int callback, final String name,
                                   final String content, final String mime) {
            if (!validContent(callback, content)) return;
            pendingDocContent = content;
            pendingDocCallback = callback;
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mime == null || mime.isEmpty() ? "application/json" : mime);
                intent.putExtra(Intent.EXTRA_TITLE, safeName(name));
                try {
                    startActivityForResult(intent, REQ_CREATE_DOC);
                } catch (Exception e) {
                    pendingDocContent = null;
                    pendingDocCallback = -1;
                    nativeResult(callback, false, "Nenhum app de arquivos/Drive respondeu.");
                }
            });
        }

        /** Restaurar manual: seletor SAF; texto volta em __lexicoImportBackup. */
        @JavascriptInterface
        public void openBackupFile() {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(intent, REQ_OPEN_BACKUP);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this,
                            "Nenhum app de arquivos/Drive respondeu ao seletor",
                            Toast.LENGTH_LONG).show();
                    runJs("window.__lexicoImportBackup && window.__lexicoImportBackup('')");
                }
            });
        }

        /* ---- Drive direto (OAuth PKCE): guardado ate registrar cliente ---- */

        @JavascriptInterface
        public void driveConnectV9(final int callback, final String clientId) {
            String passed = clientId == null ? "" : clientId.trim();
            if (!DRIVE_CLIENT_REGISTERED || DRIVE_ANDROID_CLIENT_ID.isEmpty()) {
                nativeResult(callback, false, driveNotRegisteredMessage());
                return;
            }
            if (!passed.isEmpty() && !passed.equals(DRIVE_ANDROID_CLIENT_ID)) {
                nativeResult(callback, false, driveNotRegisteredMessage());
                return;
            }
            try {
                String verifier = randomUrlSafe(48);
                String state = randomUrlSafe(24);
                byte[] digest = MessageDigest.getInstance("SHA-256")
                        .digest(verifier.getBytes(StandardCharsets.US_ASCII));
                String challenge = Base64.encodeToString(digest,
                        Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
                prefs().edit().putString("drive_client_id", DRIVE_ANDROID_CLIENT_ID)
                        .putString("drive_verifier", verifier)
                        .putString("drive_state", state)
                        .putInt("drive_callback", callback).apply();
                String auth = "https://accounts.google.com/o/oauth2/v2/auth"
                        + "?client_id=" + formEncode(DRIVE_ANDROID_CLIENT_ID)
                        + "&redirect_uri=" + formEncode(driveRedirectUri(DRIVE_ANDROID_CLIENT_ID))
                        + "&response_type=code"
                        + "&scope=" + formEncode("https://www.googleapis.com/auth/drive.file")
                        + "&code_challenge=" + formEncode(challenge)
                        + "&code_challenge_method=S256"
                        + "&state=" + formEncode(state)
                        + "&access_type=offline&prompt=consent";
                runOnUiThread(() ->
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(auth))));
            } catch (Exception e) {
                nativeResult(callback, false, errorMessage(e));
            }
        }

        @JavascriptInterface
        public void driveSaveV9(final int callback, final String content) {
            if (!validContent(callback, content)) return;
            if (!DRIVE_CLIENT_REGISTERED || DRIVE_ANDROID_CLIENT_ID.isEmpty()) {
                nativeResult(callback, false, driveNotRegisteredMessage());
                return;
            }
            new Thread(() -> {
                try {
                    JSONObject info = driveBackupFile();
                    String folder = info.getString("folder");
                    JSONObject file = info.optJSONObject("file");
                    String boundary = "mylexicoconceito" + System.currentTimeMillis();
                    JSONObject meta = new JSONObject();
                    meta.put("name", DRIVE_BACKUP_NAME);
                    if (file == null) meta.put("parents", new JSONArray().put(folder));
                    String body = "--" + boundary + "\r\n"
                            + "Content-Type: application/json; charset=UTF-8\r\n\r\n"
                            + meta + "\r\n--" + boundary + "\r\n"
                            + "Content-Type: application/json\r\n\r\n"
                            + content + "\r\n--" + boundary + "--";
                    String url = file == null
                            ? "https://www.googleapis.com/upload/drive/v3/files"
                                    + "?uploadType=multipart&fields=id,name,modifiedTime"
                            : "https://www.googleapis.com/upload/drive/v3/files/"
                                    + file.getString("id")
                                    + "?uploadType=multipart&fields=id,name,modifiedTime";
                    String result = httpText(url, file == null ? "POST" : "PATCH", body,
                            "multipart/related; boundary=" + boundary, driveToken());
                    nativeResult(callback, true, result);
                } catch (Exception e) {
                    nativeResult(callback, false, errorMessage(e));
                }
            }).start();
        }

        @JavascriptInterface
        public void driveRestoreV9(final int callback) {
            if (!DRIVE_CLIENT_REGISTERED || DRIVE_ANDROID_CLIENT_ID.isEmpty()) {
                nativeResult(callback, false, driveNotRegisteredMessage());
                return;
            }
            new Thread(() -> {
                try {
                    JSONObject info = driveBackupFile();
                    JSONObject file = info.optJSONObject("file");
                    if (file == null) {
                        nativeResult(callback, true, "");
                        return;
                    }
                    String text = httpText(
                            "https://www.googleapis.com/drive/v3/files/"
                                    + file.getString("id") + "?alt=media",
                            "GET", null, null, driveToken());
                    if (text.length() > MAX_CONTENT)
                        throw new Exception("Backup do Drive grande demais.");
                    nativeResult(callback, true, text);
                } catch (Exception e) {
                    nativeResult(callback, false, errorMessage(e));
                }
            }).start();
        }

        @JavascriptInterface
        public void driveDisconnectV9(final int callback) {
            new Thread(() -> {
                boolean hadConnection = !prefs().getString("drive_refresh", "").isEmpty()
                        || (driveAccessToken != null && !driveAccessToken.isEmpty());
                try {
                    String token = "";
                    try { token = driveToken(); } catch (Exception ignored) {}
                    if (!token.isEmpty()) {
                        try {
                            httpText("https://oauth2.googleapis.com/revoke?token="
                                    + formEncode(token), "POST", "",
                                    "application/x-www-form-urlencoded", "");
                        } catch (Exception ignored) {}
                    }
                } catch (Exception ignored) {}
                driveAccessToken = "";
                prefs().edit().clear().apply();
                nativeResult(callback, true, hadConnection
                        ? "Desconectado."
                        : "Sem conexão ativa; dados locais do Drive limpos.");
            }).start();
        }

        /* ---- compatibilidade sem callback (app publicado usa igual) ---- */

        @JavascriptInterface
        public void saveFile(final String name, final String content) {
            saveTextFile(name, content, "application/json");
        }

        @JavascriptInterface
        public void saveTextFile(final String name, final String content, final String mime) {
            final String safeName = safeName(name);
            final String safeMime = mime == null || mime.isEmpty() ? "text/plain" : mime;
            if (Build.VERSION.SDK_INT < 29
                    && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
                            != PackageManager.PERMISSION_GRANTED) {
                pendingSave = new String[]{safeName, content, safeMime};
                runOnUiThread(() -> requestPermissions(
                        new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_SAVE));
                return;
            }
            doSaveToast(safeName, content, safeMime);
        }

        @JavascriptInterface
        public void shareFile(final String name, final String content, final String mime) {
            shareFileV9(-1, name, content, mime);
        }

        @JavascriptInterface
        public void saveDocument(final String name, final String content, final String mime) {
            saveDocumentV9(-1, name, content, mime);
        }
    }

    /** Ponte legada do conceito-1.0: AndroidTTS.speak(texto, lang, rate). */
    public class LegacyTtsBridge {
        @JavascriptInterface
        public void speak(String text, String lang, double rate) {
            speakInternal("legacy", text, lang, rate, "");
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> { if (tts != null) tts.stop(); });
        }
    }

    /** Ponte legada do conceito-1.0: AndroidBridge.saveFile(nome, conteudo). */
    public class LegacyFileBridge {
        @JavascriptInterface
        public void saveFile(String name, String content) {
            new Bridge().saveTextFile(name, content, "application/json");
        }
    }

    /* ---------------- Arquivos locais ---------------- */

    private boolean validContent(int callback, String content) {
        if (content == null || content.length() > MAX_CONTENT) {
            nativeResult(callback, false, "Arquivo grande demais para salvar.");
            return false;
        }
        return true;
    }

    private String safeName(String name) {
        String value = name == null ? "my-lexico-conceito.txt" : name;
        value = value.replaceAll("[^A-Za-z0-9._-]", "_");
        return value.isEmpty() ? "my-lexico-conceito.txt" : value;
    }

    private Uri writeToDownloads(String name, String content, String mime) throws Exception {
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
            cv.put(MediaStore.Downloads.MIME_TYPE, mime);
            cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            cv.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new Exception("Downloads não respondeu.");
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                out.write(bytes);
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            getContentResolver().update(uri, done, null, null);
            return uri;
        }
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.exists()) dir.mkdirs();
        File file = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        return Uri.fromFile(file);
    }

    private void doSaveToast(final String name, final String content, final String mime) {
        new Thread(() -> {
            boolean ok = false;
            try {
                writeToDownloads(name, content, mime);
                ok = true;
            } catch (Exception ignored) {}
            final boolean success = ok;
            runOnUiThread(() -> Toast.makeText(MainActivity.this,
                    success ? name + " salvo em Downloads"
                            : "Não consegui salvar o arquivo",
                    Toast.LENGTH_LONG).show());
        }).start();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REQ_SAVE && pendingSave != null) {
            String[] pending = pendingSave;
            pendingSave = null;
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
                doSaveToast(pending[0], pending[1], pending[2]);
            } else {
                Toast.makeText(this, "Sem permissão pra salvar em Downloads",
                        Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    result = new Uri[data.getClipData().getItemCount()];
                    for (int i = 0; i < result.length; i++)
                        result[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
        }
        if (requestCode == REQ_CREATE_DOC) {
            final String content = pendingDocContent;
            final int callback = pendingDocCallback;
            pendingDocContent = null;
            pendingDocCallback = -1;
            if (resultCode == RESULT_OK && data != null && data.getData() != null
                    && content != null) {
                final Uri uri = data.getData();
                new Thread(() -> {
                    boolean ok = false;
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        out.write(content.getBytes(StandardCharsets.UTF_8));
                        ok = true;
                    } catch (Exception ignored) {}
                    nativeResult(callback, ok, ok
                            ? "Backup salvo no destino escolhido"
                            : "Não consegui salvar no destino escolhido");
                    if (callback < 0) {
                        final boolean success = ok;
                        runOnUiThread(() -> Toast.makeText(MainActivity.this,
                                success ? "Backup salvo no destino escolhido"
                                        : "Não consegui salvar no destino escolhido",
                                Toast.LENGTH_LONG).show());
                    }
                }).start();
            } else {
                nativeResult(callback, false, "Salvamento cancelado.");
            }
        }
        if (requestCode == REQ_OPEN_BACKUP) {
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                runJs("window.__lexicoImportBackup && window.__lexicoImportBackup('')");
                return;
            }
            final Uri uri = data.getData();
            new Thread(() -> {
                String text = "";
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    byte[] chunk = new byte[8192];
                    int n;
                    long total = 0;
                    while ((n = in.read(chunk)) > 0) {
                        total += n;
                        if (total > 25_000_000) throw new Exception("Arquivo acima de 25 MB.");
                        buf.write(chunk, 0, n);
                    }
                    text = new String(buf.toByteArray(), StandardCharsets.UTF_8);
                } catch (Exception ignored) {}
                runJs("window.__lexicoImportBackup && window.__lexicoImportBackup("
                        + JSONObject.quote(text) + ")");
            }).start();
        }
    }

    /* ---------------- Drive direto: infraestrutura PKCE ---------------- */

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
    }

    /** SHA-1 do certificado de assinatura deste APK, formato do Google Cloud. */
    private String signingSha1() {
        try {
            Signature[] signatures;
            if (Build.VERSION.SDK_INT >= 28) {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(),
                        PackageManager.GET_SIGNING_CERTIFICATES);
                signatures = info.signingInfo.getApkContentsSigners();
            } else {
                @SuppressWarnings("deprecation")
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(),
                        PackageManager.GET_SIGNATURES);
                @SuppressWarnings("deprecation")
                Signature[] legacy = info.signatures;
                signatures = legacy;
            }
            if (signatures == null || signatures.length == 0) return "(indisponivel)";
            byte[] digest = MessageDigest.getInstance("SHA-1")
                    .digest(signatures[0].toByteArray());
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format(Locale.US, "%02X", digest[i] & 0xff));
            }
            return sb.toString();
        } catch (Exception e) {
            return "(indisponivel)";
        }
    }

    private String driveNotRegisteredMessage() {
        return "Drive direto indisponível no Conceito: falta registrar um novo "
                + "cliente OAuth Android no Google Cloud para o package "
                + "com.berg.mylexico.conceito com SHA-1 " + signingSha1()
                + " (chave de assinatura deste APK). O cliente do app principal "
                + "(com.berg.mylexico) não funciona aqui. Depois de criar o cliente, "
                + "informe o novo client ID Android para habilitar a conexão. "
                + "Enquanto isso, use salvar/restaurar manual pelo seletor do Android "
                + "(dá para escolher o Drive).";
    }

    private SecretKey driveKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEYSTORE_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) store.getEntry(KEYSTORE_ALIAS, null)).getSecretKey();
        }
        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEYSTORE_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build());
        return generator.generateKey();
    }

    private String encryptSecret(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, driveKey());
        byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                + Base64.encodeToString(encrypted, Base64.NO_WRAP);
    }

    private String decryptSecret(String value) throws Exception {
        String[] parts = value.split(":", 2);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, driveKey(),
                new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)),
                StandardCharsets.UTF_8);
    }

    private String randomUrlSafe(int bytes) {
        byte[] raw = new byte[bytes];
        new SecureRandom().nextBytes(raw);
        return Base64.encodeToString(raw, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private String httpText(String url, String method, String body, String contentType,
                            String authorization) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setRequestMethod(method);
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(30000);
        if (authorization != null && !authorization.isEmpty())
            conn.setRequestProperty("Authorization", "Bearer " + authorization);
        if (body != null) {
            conn.setDoOutput(true);
            if (contentType != null) conn.setRequestProperty("Content-Type", contentType);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body.getBytes(StandardCharsets.UTF_8));
            }
        }
        int code = conn.getResponseCode();
        InputStream in = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        StringBuilder text = new StringBuilder();
        if (in != null) {
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(in, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) text.append(line).append('\n');
            }
        }
        if (code < 200 || code >= 300)
            throw new Exception("Google respondeu " + code + ": " + text.toString().trim());
        return text.toString();
    }

    private String formEncode(String value) throws Exception {
        return URLEncoder.encode(value, "UTF-8");
    }

    /* Para cliente Android o Google aceita o esquema reverso do client ID. */
    private String driveRedirectUri(String clientId) {
        String id = String.valueOf(clientId).trim();
        String suffix = ".apps.googleusercontent.com";
        if (id.endsWith(suffix)) id = id.substring(0, id.length() - suffix.length());
        return "com.googleusercontent.apps." + id + ":/oauth2redirect";
    }

    private String errorMessage(Exception e) {
        String raw = String.valueOf(e.getMessage());
        try {
            int start = raw.indexOf('{');
            if (start >= 0) {
                JSONObject json = new JSONObject(raw.substring(start));
                String error = json.optString("error", "");
                if (!error.isEmpty()) {
                    String desc = json.optString("error_description", "");
                    return error + (desc.isEmpty() ? "" : ": " + desc);
                }
                JSONObject nested = json.optJSONObject("error");
                if (nested != null && !nested.optString("message", "").isEmpty())
                    return "HTTP " + nested.optInt("code", 0) + ": "
                            + nested.optString("message");
            }
        } catch (Exception ignored) {}
        return raw.length() > 400 ? raw.substring(0, 400) : raw;
    }

    private void handleDriveRedirect(Uri data) {
        String code = data.getQueryParameter("code");
        String state = data.getQueryParameter("state");
        String error = data.getQueryParameter("error");
        int callback = prefs().getInt("drive_callback", -1);
        if (error != null && !error.isEmpty()) {
            String desc = data.getQueryParameter("error_description");
            nativeResult(callback, false,
                    error + (desc == null || desc.isEmpty() ? "" : ": " + desc));
            return;
        }
        if (code == null || state == null
                || !state.equals(prefs().getString("drive_state", ""))) {
            nativeResult(callback, false,
                    "access_denied: login Google cancelado ou retorno inválido "
                            + "(state não confere).");
            return;
        }
        new Thread(() -> {
            try {
                String clientId = prefs().getString("drive_client_id", "");
                String body = "code=" + formEncode(code)
                        + "&client_id=" + formEncode(clientId)
                        + "&redirect_uri=" + formEncode(driveRedirectUri(clientId))
                        + "&grant_type=authorization_code"
                        + "&code_verifier=" + formEncode(prefs().getString("drive_verifier", ""));
                JSONObject token = new JSONObject(httpText(
                        "https://oauth2.googleapis.com/token", "POST", body,
                        "application/x-www-form-urlencoded", ""));
                driveAccessToken = token.optString("access_token", "");
                String refresh = token.optString("refresh_token", "");
                SharedPreferences.Editor editor = prefs().edit();
                if (!refresh.isEmpty()) editor.putString("drive_refresh", encryptSecret(refresh));
                editor.remove("drive_verifier").remove("drive_state").apply();
                nativeResult(callback, true, driveAccount());
            } catch (Exception e) {
                nativeResult(callback, false, errorMessage(e));
            }
        }).start();
    }

    private String driveToken() throws Exception {
        if (driveAccessToken != null && !driveAccessToken.isEmpty()) return driveAccessToken;
        String encrypted = prefs().getString("drive_refresh", "");
        if (encrypted.isEmpty()) throw new Exception("Conta Google não conectada.");
        String body = "client_id=" + formEncode(prefs().getString("drive_client_id", ""))
                + "&refresh_token=" + formEncode(decryptSecret(encrypted))
                + "&grant_type=refresh_token";
        JSONObject token;
        try {
            token = new JSONObject(httpText(
                    "https://oauth2.googleapis.com/token", "POST", body,
                    "application/x-www-form-urlencoded", ""));
        } catch (Exception e) {
            if (String.valueOf(e.getMessage()).contains("invalid_grant")) {
                prefs().edit().remove("drive_refresh").apply();
                throw new Exception("invalid_grant: autorização expirada");
            }
            throw e;
        }
        driveAccessToken = token.optString("access_token", "");
        return driveAccessToken;
    }

    private String driveAccount() {
        try {
            JSONObject about = new JSONObject(httpText(
                    "https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)",
                    "GET", null, null, driveToken()));
            JSONObject user = about.optJSONObject("user");
            if (user != null) {
                String email = user.optString("emailAddress", "");
                return email.isEmpty()
                        ? user.optString("displayName", "Conta Google conectada") : email;
            }
        } catch (Exception ignored) {}
        return "Conta Google conectada";
    }

    private String driveFolderId() throws Exception {
        String token = driveToken();
        String query = URLEncoder.encode(
                "name='" + DRIVE_FOLDER_NAME
                        + "' and mimeType='application/vnd.google-apps.folder' and trashed=false",
                "UTF-8");
        JSONObject list = new JSONObject(httpText(
                "https://www.googleapis.com/drive/v3/files?q=" + query
                        + "&fields=files(id,name)&spaces=drive",
                "GET", null, null, token));
        JSONArray files = list.optJSONArray("files");
        if (files != null && files.length() > 0) return files.getJSONObject(0).getString("id");
        JSONObject created = new JSONObject(httpText(
                "https://www.googleapis.com/drive/v3/files?fields=id,name", "POST",
                "{\"name\":\"" + DRIVE_FOLDER_NAME
                        + "\",\"mimeType\":\"application/vnd.google-apps.folder\"}",
                "application/json", token));
        return created.getString("id");
    }

    private JSONObject driveBackupFile() throws Exception {
        String folder = driveFolderId();
        String query = URLEncoder.encode(
                "name='" + DRIVE_BACKUP_NAME + "' and '" + folder
                        + "' in parents and trashed=false",
                "UTF-8");
        JSONObject list = new JSONObject(httpText(
                "https://www.googleapis.com/drive/v3/files?q=" + query
                        + "&fields=files(id,name,modifiedTime,size)&spaces=drive",
                "GET", null, null, driveToken()));
        JSONArray files = list.optJSONArray("files");
        JSONObject result = new JSONObject();
        result.put("folder", folder);
        if (files != null && files.length() > 0) result.put("file", files.getJSONObject(0));
        return result;
    }

    /* ---------------- Voltar e ciclo de vida ---------------- */

    private void handleBack() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript(
                "window.__lexicoBack ? window.__lexicoBack() : false",
                value -> { if (!"true".equals(value)) finish(); });
    }

    @Override
    public void onBackPressed() {
        if (Build.VERSION.SDK_INT < 33) handleBack();
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (fileCallback != null) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
        }
        if (tts != null) { tts.stop(); tts.shutdown(); }
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
