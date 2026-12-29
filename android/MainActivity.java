package com.mkr.academy;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;
import com.google.firebase.FirebaseApp;
import com.google.firebase.auth.AuthCredential;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.GoogleAuthProvider;
import org.json.JSONObject;
import java.net.URISyntaxException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * MKR Academy - Production Java Android WebView Activity
 *
 * Full native support for:
 * 1. Native Android Credential Manager Google Sign-In + Firebase Auth synchronization
 * 2. Reliable Google Drive PDF preview, view, redirect, and download handling
 *    (Drive app -> Chrome -> Default browser fallback; DownloadManager for direct PDFs)
 * 3. target="_blank" and window.open() handling via WebChromeClient.onCreateWindow
 * 4. External social & communication app routing (WhatsApp, Instagram, Telegram, YouTube, Facebook)
 *    with automatic browser fallback when the native app is not installed
 * 5. Razorpay Checkout & UPI Intent payments (Google Pay, PhonePe, Paytm, BHIM)
 * 6. CookieManager & third-party cookie persistence across app close/reopen
 */
public class MainActivity extends AppCompatActivity {

    private static final int REQUEST_STORAGE_PERMISSION = 1001;

    private static final String GOOGLE_DRIVE_PACKAGE = "com.google.android.apps.docs";
    private static final String GOOGLE_DOCS_PACKAGE = "com.google.android.apps.docs.editors.docs";
    private static final String CHROME_PACKAGE = "com.android.chrome";

    private static final String[] WHATSAPP_PACKAGES = {"com.whatsapp", "com.whatsapp.w4b"};
    private static final String[] INSTAGRAM_PACKAGES = {"com.instagram.android"};
    private static final String[] TELEGRAM_PACKAGES = {"org.telegram.messenger", "org.telegram.messenger.web"};
    private static final String[] YOUTUBE_PACKAGES = {"com.google.android.youtube"};
    private static final String[] FACEBOOK_PACKAGES = {"com.facebook.katana", "com.facebook.lite"};

    private static final Pattern DRIVE_FILE_ID_PATTERN = Pattern.compile(
        "(?:/file/d/|/document/d/|/spreadsheets/d/|/presentation/d/|/d/|[?&]id=)([a-zA-Z0-9_-]{10,})"
    );

    private WebView webView;
    private CredentialManager credentialManager;
    private final ExecutorService authExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final String websiteUrl = "https://ais-dev-thkxnkewcmofcvdrlseylg-476803681048.asia-southeast1.run.app";

    private PendingDownload pendingDownload = null;

    private static class PendingDownload {
        final String url;
        final String userAgent;
        final String contentDisposition;
        final String mimeType;
        final String customFileName;

        PendingDownload(String url, String userAgent, String contentDisposition, String mimeType, String customFileName) {
            this.url = url;
            this.userAgent = userAgent;
            this.contentDisposition = contentDisposition;
            this.mimeType = mimeType;
            this.customFileName = customFileName;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        credentialManager = CredentialManager.create(this);
        webView = findViewById(R.id.webView);

        setupCookies();
        setupWebSettings();
        setupJavascriptBridge();
        setupWebViewClient();
        setupChromeClient();
        setupDownloadListener();
        setupBackNavigation();

        if (savedInstanceState == null) {
            String initialIntentUrl = getIntent() != null ? getIntent().getDataString() : null;
            if (initialIntentUrl != null && !initialIntentUrl.trim().isEmpty() && isTrustedOrigin(initialIntentUrl)) {
                webView.loadUrl(initialIntentUrl);
            } else {
                webView.loadUrl(websiteUrl);
            }
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String deepLinkUrl = intent != null ? intent.getDataString() : null;
        if (deepLinkUrl != null && !deepLinkUrl.trim().isEmpty() && isTrustedOrigin(deepLinkUrl) && webView != null) {
            webView.loadUrl(deepLinkUrl);
        }
    }

    private void setupCookies() {
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebSettings() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);

        // CRITICAL FOR target="_blank" AND window.open()
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);

        String defaultUserAgent = settings.getUserAgentString();
        if (defaultUserAgent != null && !defaultUserAgent.contains("MKRAcademyApp")) {
            settings.setUserAgentString(defaultUserAgent + " MKRAcademyApp/1.0");
        }
    }

    @SuppressLint("JavascriptInterface")
    private void setupJavascriptBridge() {
        webView.addJavascriptInterface(new MkrAndroidBridge(), "MKRAcademyAndroid");
    }

    private boolean isTrustedOrigin(String currentUrl) {
        if (currentUrl == null || currentUrl.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(currentUrl);
            String host = uri.getHost();
            if (host == null) return false;
            String lowerHost = host.toLowerCase();
            String websiteHost = Uri.parse(websiteUrl).getHost();
            return (websiteHost != null && lowerHost.equals(websiteHost.toLowerCase())) ||
                lowerHost.equals("mkracademy.in") ||
                lowerHost.equals("www.mkracademy.in") ||
                lowerHost.endsWith(".netlify.app") ||
                lowerHost.endsWith(".run.app") ||
                lowerHost.endsWith(".web.app") ||
                lowerHost.endsWith(".firebaseapp.com") ||
                lowerHost.equals("localhost") ||
                lowerHost.equals("127.0.0.1");
        } catch (Exception e) {
            return false;
        }
    }

    public class MkrAndroidBridge {
        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }

        @JavascriptInterface
        public boolean canHandleDownloads() {
            return true;
        }

        @JavascriptInterface
        public void startGoogleSignIn() {
            runOnUiThread(() -> {
                if (!isTrustedOrigin(webView.getUrl())) {
                    dispatchGoogleSignInError("UNTRUSTED_ORIGIN", "Untrusted origin for native sign-in.");
                    return;
                }
                launchCredentialManagerGoogleSignIn();
            });
        }

        @JavascriptInterface
        public void clearGoogleSession() {
            runOnUiThread(() -> {
                if (!isTrustedOrigin(webView.getUrl())) return;
                credentialManager.clearCredentialStateAsync(
                    new ClearCredentialStateRequest(),
                    new CancellationSignal(),
                    authExecutor,
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override
                        public void onResult(Void result) {}

                        @Override
                        public void onError(@NonNull ClearCredentialException e) {}
                    }
                );
                try {
                    if (!FirebaseApp.getApps(MainActivity.this).isEmpty()) {
                        FirebaseAuth.getInstance().signOut();
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public boolean openInGoogleDrive(String url) {
            if (url == null || url.trim().isEmpty()) {
                runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    "Google Drive link is unavailable for this PDF.",
                    Toast.LENGTH_LONG
                ).show());
                return false;
            }

            runOnUiThread(() -> {
                if (!isTrustedOrigin(webView.getUrl())) {
                    Toast.makeText(
                        MainActivity.this,
                        "Blocked opening link from untrusted context.",
                        Toast.LENGTH_SHORT
                    ).show();
                    return;
                }
                handlePdfOrDriveUrl(url, false);
            });
            return true;
        }

        @JavascriptInterface
        public boolean openExternalUrl(String url) {
            if (url == null || url.trim().isEmpty()) return false;
            runOnUiThread(() -> {
                if (!isTrustedOrigin(webView.getUrl())) {
                    Toast.makeText(
                        MainActivity.this,
                        "Blocked opening link from untrusted context.",
                        Toast.LENGTH_SHORT
                    ).show();
                    return;
                }
                handleUrlScheme(url.trim(), true, true);
            });
            return true;
        }

        @JavascriptInterface
        public boolean downloadFile(String url, String fileName, String mimeType) {
            if (url == null || url.trim().isEmpty()) {
                runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    "Download link is unavailable.",
                    Toast.LENGTH_SHORT
                ).show());
                return false;
            }

            runOnUiThread(() -> {
                if (!isTrustedOrigin(webView.getUrl())) {
                    Toast.makeText(
                        MainActivity.this,
                        "Blocked download from untrusted context.",
                        Toast.LENGTH_SHORT
                    ).show();
                    return;
                }
                handleSmartDownload(
                    url.trim(),
                    webView.getSettings().getUserAgentString(),
                    null,
                    mimeType != null ? mimeType : "application/pdf",
                    fileName
                );
            });
            return true;
        }
    }

    private void launchCredentialManagerGoogleSignIn() {
        String webClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID;
        if (webClientId == null || webClientId.trim().isEmpty()) {
            dispatchGoogleSignInError("CONFIG_ERROR", "Google Web Client ID is not configured.");
            return;
        }

        GetGoogleIdOption googleIdOption = new GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setAutoSelectEnabled(false)
            .setServerClientId(webClientId)
            .build();

        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build();

        credentialManager.getCredentialAsync(
            this,
            request,
            new CancellationSignal(),
            authExecutor,
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    handleCredentialResult(response.getCredential());
                }

                @Override
                public void onError(@NonNull GetCredentialException e) {
                    if (e instanceof GetCredentialCancellationException) {
                        dispatchGoogleSignInError(
                            "CANCELLED",
                            "Google sign-in was cancelled. Please select a Google account to continue."
                        );
                    } else if (e instanceof NoCredentialException) {
                        launchSignInWithGoogleOptionFallback(webClientId);
                    } else {
                        String msg = e.getErrorMessage() != null
                            ? e.getErrorMessage().toString()
                            : (e.getMessage() != null ? e.getMessage() : "Google account selection failed.");
                        String code = msg.toLowerCase().contains("network") ? "NETWORK_ERROR" : "ERROR";
                        dispatchGoogleSignInError(code, msg);
                    }
                }
            }
        );
    }

    private void launchSignInWithGoogleOptionFallback(String webClientId) {
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(webClientId).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(option)
            .build();

        credentialManager.getCredentialAsync(
            this,
            request,
            new CancellationSignal(),
            authExecutor,
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    handleCredentialResult(response.getCredential());
                }

                @Override
                public void onError(@NonNull GetCredentialException e) {
                    if (e instanceof GetCredentialCancellationException) {
                        dispatchGoogleSignInError(
                            "CANCELLED",
                            "Google sign-in was cancelled. Please select a Google account to continue."
                        );
                    } else if (e instanceof NoCredentialException) {
                        dispatchGoogleSignInError(
                            "NO_CREDENTIAL",
                            "No Google account found on this device. Please add a Gmail account in Android Settings and try again."
                        );
                    } else {
                        String msg = e.getErrorMessage() != null
                            ? e.getErrorMessage().toString()
                            : (e.getMessage() != null ? e.getMessage() : "Unable to connect to Google Sign-In.");
                        dispatchGoogleSignInError("ERROR", msg);
                    }
                }
            }
        );
    }

    private void handleCredentialResult(Credential credential) {
        if (credential instanceof CustomCredential &&
            GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
            try {
                GoogleIdTokenCredential googleCredential = GoogleIdTokenCredential.createFrom(credential.getData());
                String idToken = googleCredential.getIdToken();
                String email = googleCredential.getId();
                String displayName = googleCredential.getDisplayName() != null ? googleCredential.getDisplayName() : "";

                if (!FirebaseApp.getApps(this).isEmpty()) {
                    AuthCredential firebaseCred = GoogleAuthProvider.getCredential(idToken, null);
                    FirebaseAuth.getInstance()
                        .signInWithCredential(firebaseCred)
                        .addOnSuccessListener(authResult -> dispatchGoogleSignInSuccess(idToken, email, displayName))
                        .addOnFailureListener(authEx -> dispatchGoogleSignInError(
                            "ERROR",
                            authEx.getLocalizedMessage() != null ? authEx.getLocalizedMessage() : "Firebase Authentication failed."
                        ));
                } else {
                    dispatchGoogleSignInSuccess(idToken, email, displayName);
                }
            } catch (GoogleIdTokenParsingException e) {
                dispatchGoogleSignInError("ERROR", "Invalid Google ID token received from device.");
            }
        } else {
            dispatchGoogleSignInError("ERROR", "Unexpected credential type returned by Google.");
        }
    }

    private void dispatchGoogleSignInSuccess(String idToken, String email, String displayName) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("idToken", idToken);
            obj.put("email", email);
            obj.put("displayName", displayName);
            String payload = obj.toString();

            runOnUiThread(() -> {
                String js = "window.__mkrAndroidGoogleSignInSuccess && window.__mkrAndroidGoogleSignInSuccess(" + payload + ");";
                webView.evaluateJavascript(js, null);
            });
        } catch (Exception e) {
            dispatchGoogleSignInError("ERROR", "Failed to pass credential to app.");
        }
    }

    private void dispatchGoogleSignInError(String code, String message) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("code", code);
            obj.put("message", message);
            String payload = obj.toString();

            runOnUiThread(() -> {
                String js = "window.__mkrAndroidGoogleSignInError && window.__mkrAndroidGoogleSignInError(" + payload + ");";
                webView.evaluateJavascript(js, null);
            });
        } catch (Exception ignored) {}
    }

    private void setupWebViewClient() {
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request != null && request.getUrl() != null) {
                    boolean isMainFrame = Build.VERSION.SDK_INT < Build.VERSION_CODES.N || request.isForMainFrame();
                    return handleUrlScheme(request.getUrl().toString(), isMainFrame, false);
                }
                return false;
            }

            @Deprecated
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null) {
                    return handleUrlScheme(url, true, false);
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                boolean isMainFrame = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || (request != null && request.isForMainFrame());
                String targetUrl = (request != null && request.getUrl() != null) ? request.getUrl().toString() : "";
                if (isMainFrame && !targetUrl.isEmpty() && isTrustedOrigin(targetUrl)) {
                    String safeRetryUrl = targetUrl.replace("'", "");
                    String fallbackHtml = "<!doctype html><html><head><meta charset=\"utf-8\" />"
                        + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\" />"
                        + "<title>MKR Academy</title></head>"
                        + "<body style=\"font-family:sans-serif;background:#fafaf9;color:#1c1917;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;\">"
                        + "<div style=\"max-width:360px;background:#fff;border:1px solid #e7e5e4;border-radius:20px;padding:24px;box-shadow:0 8px 24px rgba(0,0,0,0.06);\">"
                        + "<div style=\"font-size:12px;font-weight:800;color:#b91c1c;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;\">MKR Academy</div>"
                        + "<h2 style=\"font-size:18px;font-weight:800;margin:0 0 8px 0;\">Unable to Connect</h2>"
                        + "<p style=\"font-size:13px;color:#57534e;line-height:1.5;margin:0 0 18px 0;\">Please check your mobile data or Wi-Fi connection and tap Retry.</p>"
                        + "<button onclick=\"window.location.replace('" + safeRetryUrl + "')\" style=\"width:100%;background:#b91c1c;color:#fff;border:none;border-radius:12px;padding:12px;font-size:13px;font-weight:700;\">Retry</button>"
                        + "</div></body></html>";
                    view.loadDataWithBaseURL(websiteUrl, fallbackHtml, "text/html", "UTF-8", null);
                }
            }
        });
    }

    private void setupChromeClient() {
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                final WebView tempWebView = new WebView(MainActivity.this);
                final AtomicBoolean handled = new AtomicBoolean(false);
                final Runnable[] cleanupHolder = new Runnable[1];

                final Runnable cleanupTemp = () -> {
                    if (cleanupHolder[0] != null) {
                        mainHandler.removeCallbacks(cleanupHolder[0]);
                        cleanupHolder[0] = null;
                    }
                    try {
                        tempWebView.stopLoading();
                        tempWebView.destroy();
                    } catch (Exception ignored) {}
                };

                cleanupHolder[0] = () -> {
                    if (!handled.get()) {
                        cleanupTemp.run();
                    }
                };
                mainHandler.postDelayed(cleanupHolder[0], 10000L);

                tempWebView.getSettings().setJavaScriptEnabled(true);
                tempWebView.getSettings().setUserAgentString(webView.getSettings().getUserAgentString());

                tempWebView.setWebViewClient(new WebViewClient() {
                    private boolean dispatchPopupUrl(String url) {
                        if (url == null || url.trim().isEmpty() || "about:blank".equals(url)) {
                            return false;
                        }
                        if (isTrustedOrigin(url) && url.contains("/api/notes/download/")) {
                            return false;
                        }
                        if (!handled.compareAndSet(false, true)) {
                            return true;
                        }
                        boolean intercepted = handleUrlScheme(url, true, true);
                        if (!intercepted && isTrustedOrigin(url)) {
                            webView.loadUrl(url);
                        } else if (!intercepted) {
                            openInExternalBrowser(url);
                        }
                        mainHandler.post(cleanupTemp);
                        return true;
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, WebResourceRequest request) {
                        if (request != null && request.getUrl() != null) {
                            return dispatchPopupUrl(request.getUrl().toString());
                        }
                        return false;
                    }

                    @Deprecated
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, String url) {
                        return dispatchPopupUrl(url);
                    }

                    @Override
                    public void onPageStarted(WebView popupView, String url, Bitmap favicon) {
                        super.onPageStarted(popupView, url, favicon);
                        if (url != null && !"about:blank".equals(url)) {
                            dispatchPopupUrl(url);
                        }
                    }
                });

                tempWebView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                    if (url != null && !url.trim().isEmpty() && handled.compareAndSet(false, true)) {
                        handleSmartDownload(url, userAgent, contentDisposition, mimetype, null);
                        mainHandler.post(cleanupTemp);
                    }
                });

                transport.setWebView(tempWebView);
                resultMsg.sendToTarget();
                return true;
            }
        });
    }

    private boolean handleUrlScheme(String url, boolean isMainFrame, boolean fromPopup) {
        if (url == null) return false;
        String trimmed = url.trim();
        if (trimmed.isEmpty()) return false;

        String lower = trimmed.toLowerCase();
        if (lower.startsWith("http://") || lower.startsWith("https://")) {
            String host = safeHost(trimmed);

            if (isPaymentOrAuthHost(host)) {
                return false;
            }

            if ((isMainFrame || fromPopup) && tryOpenSocialApp(trimmed, host)) {
                return true;
            }

            if (isGoogleDriveUrl(trimmed)) {
                if (isMainFrame || fromPopup) {
                    return handlePdfOrDriveUrl(trimmed, isGoogleDriveDownloadUrl(trimmed));
                }
                return false;
            }

            if ((isMainFrame || fromPopup) && isDirectPdfUrl(trimmed)) {
                return openDirectPdfExternally(trimmed);
            }

            if (isTrustedOrigin(trimmed)) {
                return false;
            }

            if (fromPopup) {
                return openInExternalBrowser(trimmed);
            }

            return false;
        }

        if (isUpiScheme(trimmed)) {
            return launchUpiIntentUri(trimmed);
        }

        if (lower.startsWith("intent://")) {
            return launchAndroidIntent(trimmed);
        }

        if (lower.startsWith("whatsapp://")) {
            return launchWithPackagesOrFallback(trimmed, WHATSAPP_PACKAGES, null, "WhatsApp is not installed on this device.");
        }
        if (lower.startsWith("tg://")) {
            return launchWithPackagesOrFallback(trimmed, TELEGRAM_PACKAGES, "https://t.me/", "Telegram is not installed on this device.");
        }
        if (lower.startsWith("instagram://")) {
            return launchWithPackagesOrFallback(trimmed, INSTAGRAM_PACKAGES, "https://www.instagram.com/", "Instagram is not installed on this device.");
        }
        if (lower.startsWith("vnd.youtube://")) {
            return launchWithPackagesOrFallback(trimmed, YOUTUBE_PACKAGES, "https://www.youtube.com/", "YouTube is not installed on this device.");
        }
        if (lower.startsWith("fb://")) {
            return launchWithPackagesOrFallback(trimmed, FACEBOOK_PACKAGES, "https://www.facebook.com/", "Facebook is not installed on this device.");
        }
        if (lower.startsWith("tel:")) {
            return launchGenericScheme(trimmed, "No phone app found on this device.");
        }
        if (lower.startsWith("mailto:")) {
            return launchGenericScheme(trimmed, "No email app found on this device.");
        }

        return false;
    }

    private String safeHost(String url) {
        try {
            String host = Uri.parse(url).getHost();
            if (host == null) return "";
            String lower = host.toLowerCase();
            return lower.startsWith("www.") ? lower.substring(4) : lower;
        } catch (Exception e) {
            return "";
        }
    }

    private boolean isPaymentOrAuthHost(String host) {
        return "api.razorpay.com".equals(host) ||
            "checkout.razorpay.com".equals(host) ||
            host.endsWith(".razorpay.com") ||
            host.endsWith(".razorpay.in") ||
            "accounts.google.com".equals(host) ||
            "identitytoolkit.googleapis.com".equals(host) ||
            host.endsWith(".firebaseapp.com");
    }

    private boolean isUpiScheme(String url) {
        String lower = url.toLowerCase();
        return lower.startsWith("upi://") ||
            lower.startsWith("tez://") ||
            lower.startsWith("phonepe://") ||
            lower.startsWith("paytmmp://") ||
            lower.startsWith("paytm://") ||
            lower.startsWith("bhim://");
    }

    private boolean isGoogleDriveUrl(String url) {
        String host = safeHost(url);
        return "drive.google.com".equals(host) ||
            "docs.google.com".equals(host) ||
            "drive.usercontent.google.com".equals(host) ||
            host.endsWith(".drive.google.com") ||
            host.endsWith(".docs.google.com");
    }

    private boolean isGoogleDriveDownloadUrl(String url) {
        String lower = url.toLowerCase();
        String host = safeHost(url);
        return "drive.usercontent.google.com".equals(host) ||
            lower.contains("export=download") ||
            ("drive.google.com".equals(host) && lower.contains("/uc?") && lower.contains("id="));
    }

    private String extractDriveFileId(String url) {
        Matcher matcher = DRIVE_FILE_ID_PATTERN.matcher(url);
        return matcher.find() ? matcher.group(1) : null;
    }

    private String normalizeDriveUrlForExternalApp(String url) {
        String trimmed = url.trim();
        String lower = trimmed.toLowerCase();
        if (lower.contains("/folders/") || isGoogleDriveDownloadUrl(trimmed)) {
            return trimmed;
        }
        String fileId = extractDriveFileId(trimmed);
        if (fileId != null && !fileId.isEmpty() && "drive.google.com".equals(safeHost(trimmed))) {
            if (lower.contains("/preview") || lower.contains("/open?") || lower.contains("/view")) {
                return "https://drive.google.com/file/d/" + fileId + "/view";
            }
        }
        return trimmed;
    }

    private boolean isDirectPdfUrl(String url) {
        try {
            Uri uri = Uri.parse(url);
            String path = uri.getPath() != null ? uri.getPath().toLowerCase() : "";
            String decodedPath = Uri.decode(path).toLowerCase();
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
            return path.endsWith(".pdf") ||
                ("firebasestorage.googleapis.com".equals(host) && decodedPath.endsWith(".pdf"));
        } catch (Exception e) {
            return false;
        }
    }

    private boolean tryOpenSocialApp(String url, String host) {
        String path = "";
        try {
            String rawPath = Uri.parse(url).getPath();
            if (rawPath != null) path = rawPath.toLowerCase();
        } catch (Exception ignored) {}

        if (("youtube.com".equals(host) || "m.youtube.com".equals(host) || "youtube-nocookie.com".equals(host))
            && path.startsWith("/embed/")) {
            return false;
        }

        if ("wa.me".equals(host) || "api.whatsapp.com".equals(host) || "chat.whatsapp.com".equals(host) || "web.whatsapp.com".equals(host)) {
            return launchWithPackagesOrFallback(url, WHATSAPP_PACKAGES, url, null);
        }
        if ("instagram.com".equals(host) || "instagr.am".equals(host)) {
            return launchWithPackagesOrFallback(url, INSTAGRAM_PACKAGES, url, null);
        }
        if ("t.me".equals(host) || "telegram.me".equals(host) || "telegram.org".equals(host)) {
            return launchWithPackagesOrFallback(url, TELEGRAM_PACKAGES, url, null);
        }
        if ("youtube.com".equals(host) || "m.youtube.com".equals(host) || "youtu.be".equals(host)) {
            return launchWithPackagesOrFallback(url, YOUTUBE_PACKAGES, url, null);
        }
        if ("facebook.com".equals(host) || "m.facebook.com".equals(host) || "fb.com".equals(host) || "fb.watch".equals(host) || "l.facebook.com".equals(host)) {
            return launchWithPackagesOrFallback(url, FACEBOOK_PACKAGES, url, null);
        }

        return false;
    }

    private boolean isPackageInstalled(String packageName) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getPackageManager().getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0));
            } else {
                getPackageManager().getPackageInfo(packageName, 0);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean launchWithPackagesOrFallback(String url, String[] packages, String browserFallbackUrl, String missingMessage) {
        Uri uri;
        try {
            uri = Uri.parse(url.trim());
        } catch (Exception e) {
            return true;
        }

        for (String pkg : packages) {
            if (isPackageInstalled(pkg)) {
                try {
                    Intent appIntent = new Intent(Intent.ACTION_VIEW, uri);
                    appIntent.setPackage(pkg);
                    appIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                    appIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (appIntent.resolveActivity(getPackageManager()) != null) {
                        startActivity(appIntent);
                        return true;
                    }
                } catch (Exception ignored) {}
            }
        }

        if (browserFallbackUrl != null && !browserFallbackUrl.trim().isEmpty()) {
            return openInExternalBrowser(browserFallbackUrl);
        }

        if (missingMessage != null && !missingMessage.trim().isEmpty()) {
            Toast.makeText(this, missingMessage, Toast.LENGTH_LONG).show();
        }
        return true;
    }

    private boolean handlePdfOrDriveUrl(String rawUrl, boolean preferDownload) {
        String trimmed = rawUrl.trim();
        Uri uri;
        try {
            uri = Uri.parse(trimmed);
        } catch (Exception e) {
            Toast.makeText(this, "Invalid PDF link.", Toast.LENGTH_LONG).show();
            return true;
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme) && !"http".equals(scheme)) {
            Toast.makeText(this, "Unsupported PDF link format.", Toast.LENGTH_LONG).show();
            return true;
        }

        if (preferDownload || isGoogleDriveDownloadUrl(trimmed)) {
            return openInExternalBrowser(trimmed);
        }

        String viewUrl = normalizeDriveUrlForExternalApp(trimmed);
        Uri viewUri = Uri.parse(viewUrl);
        String host = safeHost(viewUrl);

        if ("docs.google.com".equals(host) && isPackageInstalled(GOOGLE_DOCS_PACKAGE)) {
            try {
                Intent docsIntent = new Intent(Intent.ACTION_VIEW, viewUri);
                docsIntent.setPackage(GOOGLE_DOCS_PACKAGE);
                docsIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                docsIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (docsIntent.resolveActivity(getPackageManager()) != null) {
                    startActivity(docsIntent);
                    return true;
                }
            } catch (Exception ignored) {}
        }

        if (isGoogleDriveUrl(viewUrl) && isPackageInstalled(GOOGLE_DRIVE_PACKAGE)) {
            try {
                Intent driveIntent = new Intent(Intent.ACTION_VIEW, viewUri);
                driveIntent.setPackage(GOOGLE_DRIVE_PACKAGE);
                driveIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                driveIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (driveIntent.resolveActivity(getPackageManager()) != null) {
                    startActivity(driveIntent);
                    return true;
                }
            } catch (Exception ignored) {}
        }

        return openInExternalBrowser(viewUrl);
    }

    private boolean openDirectPdfExternally(String rawUrl) {
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            Intent pdfIntent = new Intent(Intent.ACTION_VIEW);
            pdfIntent.setDataAndType(uri, "application/pdf");
            pdfIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (pdfIntent.resolveActivity(getPackageManager()) != null) {
                startActivity(Intent.createChooser(pdfIntent, "Open PDF with"));
                return true;
            }
        } catch (Exception ignored) {}

        return openInExternalBrowser(rawUrl);
    }

    private boolean openInExternalBrowser(String rawUrl) {
        Uri uri;
        try {
            uri = Uri.parse(rawUrl.trim());
        } catch (Exception e) {
            Toast.makeText(this, "Invalid link URL.", Toast.LENGTH_LONG).show();
            return true;
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme) && !"http".equals(scheme)) {
            return true;
        }

        if (isPackageInstalled(CHROME_PACKAGE)) {
            try {
                Intent chromeIntent = new Intent(Intent.ACTION_VIEW, uri);
                chromeIntent.setPackage(CHROME_PACKAGE);
                chromeIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                chromeIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (chromeIntent.resolveActivity(getPackageManager()) != null) {
                    startActivity(chromeIntent);
                    return true;
                }
            } catch (Exception ignored) {}
        }

        try {
            Intent browserIntent = new Intent(Intent.ACTION_VIEW, uri);
            browserIntent.addCategory(Intent.CATEGORY_BROWSABLE);
            browserIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(browserIntent);
            return true;
        } catch (ActivityNotFoundException e) {
            Toast.makeText(
                this,
                "Please install Google Drive or a web browser (such as Chrome) to open this link.",
                Toast.LENGTH_LONG
            ).show();
            return true;
        } catch (Exception e) {
            Toast.makeText(this, "Unable to open link externally. Please try again.", Toast.LENGTH_LONG).show();
            return true;
        }
    }

    private boolean launchUpiIntentUri(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No supported UPI application found. Please install Google Pay, PhonePe, or Paytm.", Toast.LENGTH_LONG).show();
            return true;
        } catch (Exception e) {
            Toast.makeText(this, "Unable to launch UPI app.", Toast.LENGTH_SHORT).show();
            return true;
        }
    }

    private boolean launchGenericScheme(String url, String missingMessage) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, missingMessage, Toast.LENGTH_LONG).show();
            return true;
        } catch (Exception e) {
            return true;
        }
    }

    private boolean launchAndroidIntent(String intentUrl) {
        try {
            Intent intent = Intent.parseUri(intentUrl, Intent.URI_INTENT_SCHEME);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.setComponent(null);
            intent.setSelector(null);

            if (intent.resolveActivity(getPackageManager()) != null) {
                startActivity(intent);
                return true;
            }

            String fallbackUrl = intent.getStringExtra("browser_fallback_url");
            if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
                if (!handleUrlScheme(fallbackUrl, true, true)) {
                    webView.loadUrl(fallbackUrl);
                }
                return true;
            }

            String packageName = intent.getPackage();
            if (packageName != null && !packageName.isEmpty()) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName)));
                    return true;
                } catch (ActivityNotFoundException e) {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + packageName)));
                    return true;
                }
            }
        } catch (URISyntaxException ignored) {
        } catch (Exception ignored) {}
        return true;
    }

    private void setupDownloadListener() {
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && !url.trim().isEmpty()) {
                handleSmartDownload(url, userAgent, contentDisposition, mimetype, null);
            } else {
                Toast.makeText(getApplicationContext(), "Invalid PDF download link.", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void handleSmartDownload(
        String url,
        String userAgent,
        String contentDisposition,
        String mimeType,
        String customFileName
    ) {
        String trimmed = url.trim();
        String lower = trimmed.toLowerCase();
        if (lower.startsWith("blob:") || lower.startsWith("data:")) {
            Toast.makeText(this, "Please open this PDF using the Drive/Preview button.", Toast.LENGTH_LONG).show();
            return;
        }

        if (isGoogleDriveUrl(trimmed)) {
            handlePdfOrDriveUrl(trimmed, isGoogleDriveDownloadUrl(trimmed));
            return;
        }

        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            pendingDownload = new PendingDownload(trimmed, userAgent, contentDisposition, mimeType, customFileName);
            ActivityCompat.requestPermissions(
                this,
                new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                REQUEST_STORAGE_PERMISSION
            );
            return;
        }

        enqueueDownloadManager(trimmed, userAgent, contentDisposition, mimeType, customFileName);
    }

    private void enqueueDownloadManager(
        String url,
        String userAgent,
        String contentDisposition,
        String mimeType,
        String customFileName
    ) {
        try {
            Uri uri = Uri.parse(url);
            String resolvedMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType : "application/pdf";
            String rawName = (customFileName != null && !customFileName.trim().isEmpty())
                ? customFileName
                : URLUtil.guessFileName(url, contentDisposition, resolvedMime);
            String safeName = sanitizeFileName(rawName, resolvedMime);

            DownloadManager.Request request = new DownloadManager.Request(uri);
            request.setMimeType(resolvedMime);
            request.setTitle(safeName);
            request.setDescription("Downloading MKR Academy study material...");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName);

            if (userAgent != null && !userAgent.trim().isEmpty()) {
                request.addRequestHeader("User-Agent", userAgent);
            }
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null && !cookies.trim().isEmpty()) {
                request.addRequestHeader("Cookie", cookies);
            }

            DownloadManager downloadManager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (downloadManager != null) {
                downloadManager.enqueue(request);
                Toast.makeText(this, "Downloading " + safeName + "...", Toast.LENGTH_SHORT).show();
            } else {
                openDirectPdfExternally(url);
            }
        } catch (Exception e) {
            openDirectPdfExternally(url);
        }
    }

    private String sanitizeFileName(String input, String mimeType) {
        String cleaned = input.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (cleaned.isEmpty()) cleaned = "MKR_Academy_Note";
        if ("application/pdf".equalsIgnoreCase(mimeType) && !cleaned.toLowerCase().endsWith(".pdf")) {
            cleaned = cleaned + ".pdf";
        }
        return cleaned.length() > 120 ? cleaned.substring(0, 120) : cleaned;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_STORAGE_PERMISSION) {
            PendingDownload pending = pendingDownload;
            pendingDownload = null;
            if (pending != null) {
                if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                    enqueueDownloadManager(
                        pending.url,
                        pending.userAgent,
                        pending.contentDisposition,
                        pending.mimeType,
                        pending.customFileName
                    );
                } else {
                    openDirectPdfExternally(pending.url);
                }
            }
        }
    }

    private void setupBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        CookieManager.getInstance().flush();
        super.onStop();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.removeJavascriptInterface("MKRAcademyAndroid");
        }
        authExecutor.shutdownNow();
        super.onDestroy();
    }
}
