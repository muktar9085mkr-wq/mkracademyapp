package com.mkr.academy

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.ViewGroup
import android.webkit.*
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.net.URISyntaxException
import java.util.concurrent.atomic.AtomicBoolean

/**
 * MKR Academy - Production Android WebView Activity (Kotlin)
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
 * 7. Android 11+ package visibility and safe permission-aware DownloadManager support
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var credentialManager: CredentialManager
    private val mainHandler = Handler(Looper.getMainLooper())

    // Replace with your live custom/Netlify domain or Cloud Run URL
    private val websiteUrl = "https://ais-dev-thkxnkewcmofcvdrlseylg-476803681048.asia-southeast1.run.app"
    private var lastLoadedUrl: String = websiteUrl

    private data class PendingDownload(
        val url: String,
        val userAgent: String?,
        val contentDisposition: String?,
        val mimeType: String?,
        val customFileName: String?
    )

    private var pendingDownload: PendingDownload? = null

    companion object {
        private const val REQUEST_STORAGE_PERMISSION = 1001

        private const val GOOGLE_DRIVE_PACKAGE = "com.google.android.apps.docs"
        private const val GOOGLE_DOCS_PACKAGE = "com.google.android.apps.docs.editors.docs"
        private const val CHROME_PACKAGE = "com.android.chrome"

        private val WHATSAPP_PACKAGES = listOf("com.whatsapp", "com.whatsapp.w4b")
        private val INSTAGRAM_PACKAGES = listOf("com.instagram.android")
        private val TELEGRAM_PACKAGES = listOf("org.telegram.messenger", "org.telegram.messenger.web")
        private val YOUTUBE_PACKAGES = listOf("com.google.android.youtube")
        private val FACEBOOK_PACKAGES = listOf("com.facebook.katana", "com.facebook.lite")
        private val DRIVE_FILE_ID_REGEX = Regex("""(?:/file/d/|/document/d/|/spreadsheets/d/|/presentation/d/|/d/|[?&]id=)([a-zA-Z0-9_-]{10,})""")
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        credentialManager = CredentialManager.create(this)
        webView = findViewById(R.id.webView)

        setupCookies()
        setupWebSettings()
        setupJavascriptBridge()
        setupWebViewClient()
        setupChromeClient()
        setupDownloadListener()
        setupBackNavigation()

        if (savedInstanceState == null) {
            val initialIntentUrl = intent?.dataString
            if (!initialIntentUrl.isNullOrBlank() && isTrustedOrigin(initialIntentUrl)) {
                webView.loadUrl(initialIntentUrl)
            } else {
                webView.loadUrl(websiteUrl)
            }
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        val deepLinkUrl = intent?.dataString
        if (!deepLinkUrl.isNullOrBlank() && isTrustedOrigin(deepLinkUrl) && ::webView.isInitialized) {
            webView.loadUrl(deepLinkUrl)
        }
    }

    private fun setupCookies() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebSettings() {
        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        settings.mediaPlaybackRequiresUserGesture = false

        // CRITICAL FOR target="_blank" AND window.open():
        // Must be paired with WebChromeClient.onCreateWindow(...)
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.setSupportMultipleWindows(true)

        // Append custom indicator to User-Agent while preserving normal Chrome browser UA
        val defaultUserAgent = settings.userAgentString
        if (!defaultUserAgent.contains("MKRAcademyApp")) {
            settings.userAgentString = "$defaultUserAgent MKRAcademyApp/1.0"
        }
    }

    /**
     * Exposes native Android Credential Manager, external Drive/app intents,
     * and DownloadManager APIs to the MKR Academy WebView.
     */
    @SuppressLint("JavascriptInterface")
    private fun setupJavascriptBridge() {
        webView.addJavascriptInterface(MkrAndroidBridge(), "MKRAcademyAndroid")
    }

    private fun isTrustedOrigin(currentUrl: String?): Boolean {
        if (currentUrl.isNullOrBlank()) return false
        return try {
            val uri = Uri.parse(currentUrl)
            val host = uri.host?.lowercase() ?: return false
            val websiteHost = Uri.parse(websiteUrl).host?.lowercase()
            host == websiteHost ||
                host == "mkracademy.in" ||
                host == "www.mkracademy.in" ||
                host.endsWith(".netlify.app") ||
                host.endsWith(".run.app") ||
                host.endsWith(".web.app") ||
                host.endsWith(".firebaseapp.com") ||
                host == "localhost" ||
                host == "127.0.0.1"
        } catch (_: Exception) {
            false
        }
    }

    inner class MkrAndroidBridge {
        @JavascriptInterface
        fun isAndroidApp(): Boolean = true

        @JavascriptInterface
        fun canHandleDownloads(): Boolean = true

        @JavascriptInterface
        fun startGoogleSignIn() {
            runOnUiThread {
                if (!isTrustedOrigin(webView.url)) {
                    dispatchGoogleSignInError("UNTRUSTED_ORIGIN", "Untrusted origin for native sign-in.")
                    return@runOnUiThread
                }
                launchCredentialManagerGoogleSignIn()
            }
        }

        @JavascriptInterface
        fun clearGoogleSession() {
            runOnUiThread {
                if (!isTrustedOrigin(webView.url)) return@runOnUiThread
                lifecycleScope.launch {
                    try {
                        credentialManager.clearCredentialState(ClearCredentialStateRequest())
                    } catch (_: Exception) {
                        // Non-blocking cleanup
                    }
                    try {
                        if (FirebaseApp.getApps(this@MainActivity).isNotEmpty()) {
                            FirebaseAuth.getInstance().signOut()
                        }
                    } catch (_: Exception) {
                        // Non-blocking cleanup
                    }
                }
            }
        }

        @JavascriptInterface
        fun openInGoogleDrive(url: String?): Boolean {
            if (url.isNullOrBlank()) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Google Drive link is unavailable for this PDF.",
                        Toast.LENGTH_LONG
                    ).show()
                }
                return false
            }

            runOnUiThread {
                if (!isTrustedOrigin(webView.url)) {
                    Toast.makeText(
                        this@MainActivity,
                        "Blocked opening link from untrusted context.",
                        Toast.LENGTH_SHORT
                    ).show()
                    return@runOnUiThread
                }
                handlePdfOrDriveUrl(url, preferDownload = false)
            }
            return true
        }

        @JavascriptInterface
        fun openExternalUrl(url: String?): Boolean {
            if (url.isNullOrBlank()) return false
            runOnUiThread {
                if (!isTrustedOrigin(webView.url)) {
                    Toast.makeText(
                        this@MainActivity,
                        "Blocked opening link from untrusted context.",
                        Toast.LENGTH_SHORT
                    ).show()
                    return@runOnUiThread
                }
                handleUrlScheme(url.trim(), isMainFrame = true, fromPopup = true)
            }
            return true
        }

        @JavascriptInterface
        fun downloadFile(url: String?, fileName: String?, mimeType: String?): Boolean {
            if (url.isNullOrBlank()) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Download link is unavailable.",
                        Toast.LENGTH_SHORT
                    ).show()
                }
                return false
            }

            runOnUiThread {
                if (!isTrustedOrigin(webView.url)) {
                    Toast.makeText(
                        this@MainActivity,
                        "Blocked download from untrusted context.",
                        Toast.LENGTH_SHORT
                    ).show()
                    return@runOnUiThread
                }
                handleSmartDownload(
                    url = url.trim(),
                    userAgent = webView.settings.userAgentString,
                    contentDisposition = null,
                    mimeType = mimeType ?: "application/pdf",
                    customFileName = fileName
                )
            }
            return true
        }
    }

    /**
     * Launches native Android Google Account Picker via Credential Manager.
     */
    private fun launchCredentialManagerGoogleSignIn() {
        val webClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID
        if (webClientId.isBlank()) {
            dispatchGoogleSignInError("CONFIG_ERROR", "Google Web Client ID is not configured.")
            return
        }

        lifecycleScope.launch {
            try {
                val googleIdOption = GetGoogleIdOption.Builder()
                    .setFilterByAuthorizedAccounts(false)
                    .setAutoSelectEnabled(false)
                    .setServerClientId(webClientId)
                    .build()

                val request = GetCredentialRequest.Builder()
                    .addCredentialOption(googleIdOption)
                    .build()

                val result = credentialManager.getCredential(
                    context = this@MainActivity,
                    request = request
                )
                handleCredentialResult(result.credential)
            } catch (_: GetCredentialCancellationException) {
                dispatchGoogleSignInError(
                    "CANCELLED",
                    "Google sign-in was cancelled. Please select a Google account to continue."
                )
            } catch (_: NoCredentialException) {
                launchSignInWithGoogleOptionFallback(webClientId)
            } catch (e: GetCredentialException) {
                val msg = e.errorMessage?.toString() ?: e.message ?: "Google account selection failed."
                val code = if (msg.contains("network", ignoreCase = true)) "NETWORK_ERROR" else "ERROR"
                dispatchGoogleSignInError(code, msg)
            } catch (e: Exception) {
                dispatchGoogleSignInError("ERROR", e.localizedMessage ?: "Failed to complete Google Sign-In.")
            }
        }
    }

    private fun launchSignInWithGoogleOptionFallback(webClientId: String) {
        lifecycleScope.launch {
            try {
                val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(webClientId).build()
                val request = GetCredentialRequest.Builder()
                    .addCredentialOption(signInWithGoogleOption)
                    .build()

                val result = credentialManager.getCredential(
                    context = this@MainActivity,
                    request = request
                )
                handleCredentialResult(result.credential)
            } catch (_: GetCredentialCancellationException) {
                dispatchGoogleSignInError(
                    "CANCELLED",
                    "Google sign-in was cancelled. Please select a Google account to continue."
                )
            } catch (_: NoCredentialException) {
                dispatchGoogleSignInError(
                    "NO_CREDENTIAL",
                    "No Google account found on this device. Please add a Gmail account in Android Settings and try again."
                )
            } catch (e: GetCredentialException) {
                val msg = e.errorMessage?.toString() ?: e.message ?: "Unable to connect to Google Sign-In."
                dispatchGoogleSignInError("ERROR", msg)
            } catch (e: Exception) {
                dispatchGoogleSignInError("ERROR", e.localizedMessage ?: "Google Sign-In failed.")
            }
        }
    }

    private fun handleCredentialResult(credential: androidx.credentials.Credential) {
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            try {
                val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                val idToken = googleCredential.idToken
                val email = googleCredential.id
                val displayName = googleCredential.displayName ?: ""

                if (FirebaseApp.getApps(this).isNotEmpty()) {
                    val firebaseCred = GoogleAuthProvider.getCredential(idToken, null)
                    FirebaseAuth.getInstance()
                        .signInWithCredential(firebaseCred)
                        .addOnSuccessListener {
                            dispatchGoogleSignInSuccess(idToken, email, displayName)
                        }
                        .addOnFailureListener { authEx ->
                            dispatchGoogleSignInError(
                                "ERROR",
                                authEx.localizedMessage ?: "Firebase Authentication failed."
                            )
                        }
                } else {
                    dispatchGoogleSignInSuccess(idToken, email, displayName)
                }
            } catch (_: GoogleIdTokenParsingException) {
                dispatchGoogleSignInError("ERROR", "Invalid Google ID token received from device.")
            }
        } else {
            dispatchGoogleSignInError("ERROR", "Unexpected credential type returned by Google.")
        }
    }

    private fun dispatchGoogleSignInSuccess(idToken: String, email: String, displayName: String) {
        val payload = JSONObject().apply {
            put("idToken", idToken)
            put("email", email)
            put("displayName", displayName)
        }.toString()

        runOnUiThread {
            val js = "window.__mkrAndroidGoogleSignInSuccess && window.__mkrAndroidGoogleSignInSuccess($payload);"
            webView.evaluateJavascript(js, null)
        }
    }

    private fun dispatchGoogleSignInError(code: String, message: String) {
        val payload = JSONObject().apply {
            put("code", code)
            put("message", message)
        }.toString()

        runOnUiThread {
            val js = "window.__mkrAndroidGoogleSignInError && window.__mkrAndroidGoogleSignInError($payload);"
            webView.evaluateJavascript(js, null)
        }
    }

    private fun setupWebViewClient() {
        webView.webViewClient = object : WebViewClient() {

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                val isMainFrame = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    request.isForMainFrame
                } else {
                    true
                }
                return handleUrlScheme(url, isMainFrame = isMainFrame, fromPopup = false)
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                if (url.isNullOrBlank()) return false
                return handleUrlScheme(url, isMainFrame = true, fromPopup = false)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!url.isNullOrBlank() && isTrustedOrigin(url)) {
                    lastLoadedUrl = url
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!url.isNullOrBlank() && isTrustedOrigin(url)) {
                    lastLoadedUrl = url
                }
                CookieManager.getInstance().flush()
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                super.onReceivedError(view, request, error)
                val isMainFrame = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    request?.isForMainFrame == true
                } else {
                    true
                }
                val targetUrl = request?.url?.toString() ?: ""
                // Only replace the page for genuine main-frame errors on our own trusted origin.
                // Never overwrite the app when an external redirect or Drive intent is cancelled.
                if (isMainFrame && targetUrl.isNotBlank() && isTrustedOrigin(targetUrl)) {
                    val safeRetryUrl = targetUrl.replace("'", "")
                    val fallbackHtml = """
                        <!doctype html>
                        <html>
                          <head>
                            <meta charset="utf-8" />
                            <meta name="viewport" content="width=device-width,initial-scale=1" />
                            <title>MKR Academy</title>
                          </head>
                          <body style="font-family:sans-serif;background:#fafaf9;color:#1c1917;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
                            <div style="max-width:360px;background:#fff;border:1px solid #e7e5e4;border-radius:20px;padding:24px;box-shadow:0 8px 24px rgba(0,0,0,0.06);">
                              <div style="font-size:12px;font-weight:800;color:#b91c1c;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">MKR Academy</div>
                              <h2 style="font-size:18px;font-weight:800;margin:0 0 8px 0;">Unable to Connect</h2>
                              <p style="font-size:13px;color:#57534e;line-height:1.5;margin:0 0 18px 0;">Please check your mobile data or Wi-Fi connection and tap Retry.</p>
                              <button onclick="window.location.replace('$safeRetryUrl')" style="width:100%;background:#b91c1c;color:#fff;border:none;border-radius:12px;padding:12px;font-size:13px;font-weight:700;">Retry</button>
                            </div>
                          </body>
                        </html>
                    """.trimIndent()
                    view?.loadDataWithBaseURL(websiteUrl, fallbackHtml, "text/html", "UTF-8", null)
                }
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val parent = view?.parent as? ViewGroup
                    val layoutParams = view?.layoutParams
                    val recoveryUrl = if (isTrustedOrigin(lastLoadedUrl)) lastLoadedUrl else websiteUrl

                    try {
                        view?.let { deadWebView ->
                            deadWebView.removeJavascriptInterface("MKRAcademyAndroid")
                            parent?.removeView(deadWebView)
                            deadWebView.destroy()
                        }

                        val freshWebView = WebView(this@MainActivity).apply {
                            id = R.id.webView
                            if (layoutParams != null) {
                                this.layoutParams = layoutParams
                            }
                        }
                        parent?.addView(freshWebView)
                        webView = freshWebView

                        setupCookies()
                        setupWebSettings()
                        setupJavascriptBridge()
                        setupWebViewClient()
                        setupChromeClient()
                        setupDownloadListener()
                        webView.loadUrl(recoveryUrl)
                    } catch (_: Exception) {
                        recreate()
                    }
                    return true
                }
                return super.onRenderProcessGone(view, detail)
            }
        }
    }

    /**
     * Handles target="_blank" and window.open() links by routing them through a disposable
     * WebView that follows HTTP redirects (e.g., /api/notes/download/:id -> Google Drive)
     * and dispatches the resolved URL to Drive, DownloadManager, social apps, or browser.
     */
    private fun setupChromeClient() {
        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false

                val tempWebView = WebView(this@MainActivity)
                val handled = AtomicBoolean(false)
                var cleanupRunnable: Runnable? = null

                fun cleanupTemp() {
                    cleanupRunnable?.let { mainHandler.removeCallbacks(it) }
                    cleanupRunnable = null
                    try {
                        tempWebView.stopLoading()
                        tempWebView.destroy()
                    } catch (_: Exception) {
                        // Already destroyed
                    }
                }

                fun dispatchPopupUrl(url: String): Boolean {
                    if (url.isBlank() || url == "about:blank") return false
                    // Let server download redirect endpoints continue resolving inside tempWebView
                    if (isTrustedOrigin(url) && url.contains("/api/notes/download/")) {
                        return false
                    }
                    if (!handled.compareAndSet(false, true)) {
                        return true
                    }
                    val intercepted = handleUrlScheme(url, isMainFrame = true, fromPopup = true)
                    if (!intercepted && isTrustedOrigin(url)) {
                        // Keep internal app navigation inside the primary WebView
                        webView.loadUrl(url)
                    } else if (!intercepted) {
                        openInExternalBrowser(url)
                    }
                    mainHandler.post { cleanupTemp() }
                    return true
                }

                cleanupRunnable = Runnable {
                    if (!handled.get()) {
                        cleanupTemp()
                    }
                }
                mainHandler.postDelayed(cleanupRunnable!!, 10000L)

                tempWebView.settings.javaScriptEnabled = true
                tempWebView.settings.userAgentString = webView.settings.userAgentString

                tempWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        popupView: WebView?,
                        request: WebResourceRequest?
                    ): Boolean {
                        val url = request?.url?.toString() ?: return false
                        return dispatchPopupUrl(url)
                    }

                    @Deprecated("Deprecated in Java")
                    override fun shouldOverrideUrlLoading(popupView: WebView?, url: String?): Boolean {
                        if (url.isNullOrBlank()) return false
                        return dispatchPopupUrl(url)
                    }

                    override fun onPageStarted(popupView: WebView?, url: String?, favicon: Bitmap?) {
                        super.onPageStarted(popupView, url, favicon)
                        if (!url.isNullOrBlank() && url != "about:blank") {
                            dispatchPopupUrl(url)
                        }
                    }
                }

                tempWebView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
                    if (!url.isNullOrBlank() && handled.compareAndSet(false, true)) {
                        handleSmartDownload(url, userAgent, contentDisposition, mimetype, null)
                        mainHandler.post { cleanupTemp() }
                    }
                }

                transport.webView = tempWebView
                resultMsg.sendToTarget()
                return true
            }

            override fun onCloseWindow(window: WebView?) {
                super.onCloseWindow(window)
            }
        }
    }

    /**
     * Unified URL router preserving Razorpay, Firebase Auth, and embedded iframes inside WebView
     * while routing Google Drive PDFs, direct PDFs, UPI schemes, and social apps natively.
     */
    private fun handleUrlScheme(url: String, isMainFrame: Boolean, fromPopup: Boolean): Boolean {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) return false

        if (trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true)
        ) {
            val host = safeHost(trimmed)

            // 1. Always keep Razorpay checkout and Firebase / Google auth inside WebView
            if (isPaymentOrAuthHost(host)) {
                return false
            }

            // 2. Social media apps (top-level clicks or target="_blank" popups only; keep YouTube /embed/ iframes inside page)
            if ((isMainFrame || fromPopup) && tryOpenSocialApp(trimmed, host)) {
                return true
            }

            // 3. Google Drive / Docs PDFs (top-level clicks, /preview opened as popup, or downloads)
            //    Inline embedded /preview iframes (!isMainFrame && !fromPopup) remain inside WebView.
            if (isGoogleDriveUrl(trimmed)) {
                if (isMainFrame || fromPopup) {
                    return handlePdfOrDriveUrl(trimmed, preferDownload = isGoogleDriveDownloadUrl(trimmed))
                }
                return false
            }

            // 4. Direct PDF links (e.g., Firebase Storage PDFs or *.pdf files)
            if ((isMainFrame || fromPopup) && isDirectPdfUrl(trimmed)) {
                return openDirectPdfExternally(trimmed)
            }

            // 5. Other trusted MKR Academy URLs stay inside WebView
            if (isTrustedOrigin(trimmed)) {
                return false
            }

            // 6. Unknown external links opened in a popup / target="_blank" go to default browser
            if (fromPopup) {
                return openInExternalBrowser(trimmed)
            }

            return false
        }

        // Direct UPI payment schemes
        if (isUpiScheme(trimmed)) {
            return launchUpiIntentUri(trimmed)
        }

        // Android Intent scheme (intent://...#Intent;scheme=upi;...)
        if (trimmed.startsWith("intent://", ignoreCase = true)) {
            return launchAndroidIntent(trimmed)
        }

        // Communication & social custom schemes
        val lower = trimmed.lowercase()
        return when {
            lower.startsWith("whatsapp://") -> launchWithPackagesOrFallback(
                trimmed, WHATSAPP_PACKAGES, null, "WhatsApp is not installed on this device."
            )
            lower.startsWith("tg://") -> launchWithPackagesOrFallback(
                trimmed, TELEGRAM_PACKAGES, "https://t.me/", "Telegram is not installed on this device."
            )
            lower.startsWith("instagram://") -> launchWithPackagesOrFallback(
                trimmed, INSTAGRAM_PACKAGES, "https://www.instagram.com/", "Instagram is not installed on this device."
            )
            lower.startsWith("vnd.youtube://") -> launchWithPackagesOrFallback(
                trimmed, YOUTUBE_PACKAGES, "https://www.youtube.com/", "YouTube is not installed on this device."
            )
            lower.startsWith("fb://") -> launchWithPackagesOrFallback(
                trimmed, FACEBOOK_PACKAGES, "https://www.facebook.com/", "Facebook is not installed on this device."
            )
            lower.startsWith("tel:") -> launchGenericScheme(trimmed, "No phone app found on this device.")
            lower.startsWith("mailto:") -> launchGenericScheme(trimmed, "No email app found on this device.")
            else -> false
        }
    }

    private fun safeHost(url: String): String {
        return try {
            Uri.parse(url).host?.lowercase()?.removePrefix("www.") ?: ""
        } catch (_: Exception) {
            ""
        }
    }

    private fun isPaymentOrAuthHost(host: String): Boolean {
        return host == "api.razorpay.com" ||
            host == "checkout.razorpay.com" ||
            host.endsWith(".razorpay.com") ||
            host.endsWith(".razorpay.in") ||
            host == "accounts.google.com" ||
            host == "identitytoolkit.googleapis.com" ||
            host.endsWith(".firebaseapp.com")
    }

    private fun isUpiScheme(url: String): Boolean {
        val lower = url.lowercase()
        return lower.startsWith("upi://") ||
            lower.startsWith("tez://") ||
            lower.startsWith("phonepe://") ||
            lower.startsWith("paytmmp://") ||
            lower.startsWith("paytm://") ||
            lower.startsWith("bhim://")
    }

    private fun isGoogleDriveUrl(url: String): Boolean {
        val host = safeHost(url)
        return host == "drive.google.com" ||
            host == "docs.google.com" ||
            host == "drive.usercontent.google.com" ||
            host.endsWith(".drive.google.com") ||
            host.endsWith(".docs.google.com")
    }

    private fun isGoogleDriveDownloadUrl(url: String): Boolean {
        val lower = url.lowercase()
        val host = safeHost(url)
        return host == "drive.usercontent.google.com" ||
            lower.contains("export=download") ||
            (host == "drive.google.com" && lower.contains("/uc?") && lower.contains("id="))
    }

    private fun extractDriveFileId(url: String): String? {
        return DRIVE_FILE_ID_REGEX.find(url)?.groupValues?.getOrNull(1)
    }

    /**
     * Converts embedded /preview links into standard /view links for the Google Drive Android app.
     * Leaves restricted/public permissions completely untouched (never bypasses Drive auth).
     */
    private fun normalizeDriveUrlForExternalApp(url: String): String {
        val trimmed = url.trim()
        val lower = trimmed.lowercase()
        if (lower.contains("/folders/") || isGoogleDriveDownloadUrl(trimmed)) {
            return trimmed
        }
        val fileId = extractDriveFileId(trimmed)
        if (!fileId.isNullOrBlank() && safeHost(trimmed) == "drive.google.com") {
            if (lower.contains("/preview") || lower.contains("/open?") || lower.contains("/view")) {
                return "https://drive.google.com/file/d/$fileId/view"
            }
        }
        return trimmed
    }

    private fun isDirectPdfUrl(url: String): Boolean {
        return try {
            val uri = Uri.parse(url)
            val path = (uri.path ?: "").lowercase()
            val decodedPath = Uri.decode(path).lowercase()
            path.endsWith(".pdf") ||
                (uri.host?.lowercase() == "firebasestorage.googleapis.com" && decodedPath.endsWith(".pdf"))
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Opens WhatsApp, Instagram, Telegram, YouTube, or Facebook directly in the native app.
     * Automatically falls back to the default external browser if the app is not installed.
     */
    private fun tryOpenSocialApp(url: String, host: String): Boolean {
        val path = try {
            Uri.parse(url).path?.lowercase() ?: ""
        } catch (_: Exception) {
            ""
        }

        // Preserve embedded YouTube players inside iframes/pages
        if ((host == "youtube.com" || host == "m.youtube.com" || host == "youtube-nocookie.com") &&
            path.startsWith("/embed/")
        ) {
            return false
        }

        return when {
            host == "wa.me" || host == "api.whatsapp.com" || host == "chat.whatsapp.com" || host == "web.whatsapp.com" ->
                launchWithPackagesOrFallback(url, WHATSAPP_PACKAGES, url, null)

            host == "instagram.com" || host == "instagr.am" ->
                launchWithPackagesOrFallback(url, INSTAGRAM_PACKAGES, url, null)

            host == "t.me" || host == "telegram.me" || host == "telegram.org" ->
                launchWithPackagesOrFallback(url, TELEGRAM_PACKAGES, url, null)

            host == "youtube.com" || host == "m.youtube.com" || host == "youtu.be" ->
                launchWithPackagesOrFallback(url, YOUTUBE_PACKAGES, url, null)

            host == "facebook.com" || host == "m.facebook.com" || host == "fb.com" || host == "fb.watch" || host == "l.facebook.com" ->
                launchWithPackagesOrFallback(url, FACEBOOK_PACKAGES, url, null)

            else -> false
        }
    }

    private fun isPackageInstalled(packageName: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun launchWithPackagesOrFallback(
        url: String,
        packages: List<String>,
        browserFallbackUrl: String?,
        missingMessage: String?
    ): Boolean {
        val uri = try {
            Uri.parse(url.trim())
        } catch (_: Exception) {
            return true
        }

        for (pkg in packages) {
            if (isPackageInstalled(pkg)) {
                try {
                    val appIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                        setPackage(pkg)
                        addCategory(Intent.CATEGORY_BROWSABLE)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    if (appIntent.resolveActivity(packageManager) != null) {
                        startActivity(appIntent)
                        return true
                    }
                } catch (_: Exception) {
                    // Try next package or fallback browser
                }
            }
        }

        if (!browserFallbackUrl.isNullOrBlank()) {
            return openInExternalBrowser(browserFallbackUrl)
        }

        if (!missingMessage.isNullOrBlank()) {
            Toast.makeText(this, missingMessage, Toast.LENGTH_LONG).show()
        }
        return true
    }

    /**
     * Handles Google Drive PDFs:
     * - For download URLs (uc?export=download / drive.usercontent.google.com):
     *   opens Chrome / default external browser so Google handles redirects, virus-scan confirm,
     *   and restricted-file Google Sign-In reliably without corrupting the downloaded file.
     * - For preview / view / share URLs:
     *   prefers Google Drive app (or Docs app for Docs/Sheets/Slides), then Chrome, then default browser.
     */
    private fun handlePdfOrDriveUrl(rawUrl: String, preferDownload: Boolean): Boolean {
        val trimmed = rawUrl.trim()
        val uri = try {
            Uri.parse(trimmed)
        } catch (_: Exception) {
            Toast.makeText(this, "Invalid PDF link.", Toast.LENGTH_LONG).show()
            return true
        }

        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") {
            Toast.makeText(this, "Unsupported PDF link format.", Toast.LENGTH_LONG).show()
            return true
        }

        // Download links (export=download / drive.usercontent) work most reliably in Chrome/Browser
        if (preferDownload || isGoogleDriveDownloadUrl(trimmed)) {
            return openInExternalBrowser(trimmed)
        }

        val viewUrl = normalizeDriveUrlForExternalApp(trimmed)
        val viewUri = Uri.parse(viewUrl)
        val host = safeHost(viewUrl)

        // 1. Prefer Google Docs app for Google Docs links if installed
        if (host == "docs.google.com" && isPackageInstalled(GOOGLE_DOCS_PACKAGE)) {
            try {
                val docsIntent = Intent(Intent.ACTION_VIEW, viewUri).apply {
                    setPackage(GOOGLE_DOCS_PACKAGE)
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                if (docsIntent.resolveActivity(packageManager) != null) {
                    startActivity(docsIntent)
                    return true
                }
            } catch (_: Exception) {
                // Fall through to Drive / browser
            }
        }

        // 2. Prefer Google Drive app for Drive links if installed
        if (isGoogleDriveUrl(viewUrl) && isPackageInstalled(GOOGLE_DRIVE_PACKAGE)) {
            try {
                val driveIntent = Intent(Intent.ACTION_VIEW, viewUri).apply {
                    setPackage(GOOGLE_DRIVE_PACKAGE)
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                if (driveIntent.resolveActivity(packageManager) != null) {
                    startActivity(driveIntent)
                    return true
                }
            } catch (_: Exception) {
                // Fall through to browser
            }
        }

        // 3. Fallback to Chrome -> default system browser
        return openInExternalBrowser(viewUrl)
    }

    /**
     * Opens a direct PDF URL in an installed PDF viewer (Adobe, Google PDF Viewer, Drive)
     * or falls back to Chrome / default browser.
     */
    private fun openDirectPdfExternally(rawUrl: String): Boolean {
        val uri = try {
            Uri.parse(rawUrl.trim())
        } catch (_: Exception) {
            return true
        }

        try {
            val pdfIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/pdf")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
            }
            if (pdfIntent.resolveActivity(packageManager) != null) {
                startActivity(Intent.createChooser(pdfIntent, "Open PDF with"))
                return true
            }
        } catch (_: Exception) {
            // Fall back to external browser below
        }

        return openInExternalBrowser(rawUrl)
    }

    private fun openInExternalBrowser(rawUrl: String): Boolean {
        val uri = try {
            Uri.parse(rawUrl.trim())
        } catch (_: Exception) {
            Toast.makeText(this, "Invalid link URL.", Toast.LENGTH_LONG).show()
            return true
        }

        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") {
            return true
        }

        // 1. Prefer Google Chrome if installed
        if (isPackageInstalled(CHROME_PACKAGE)) {
            try {
                val chromeIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                    setPackage(CHROME_PACKAGE)
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                if (chromeIntent.resolveActivity(packageManager) != null) {
                    startActivity(chromeIntent)
                    return true
                }
            } catch (_: Exception) {
                // Fall through to generic browser
            }
        }

        // 2. Generic system browser fallback
        return try {
            val browserIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            startActivity(browserIntent)
            true
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(
                this,
                "Please install Google Drive or a web browser (such as Chrome) to open this link.",
                Toast.LENGTH_LONG
            ).show()
            true
        } catch (_: Exception) {
            Toast.makeText(
                this,
                "Unable to open link externally. Please try again.",
                Toast.LENGTH_LONG
            ).show()
            true
        }
    }

    private fun launchUpiIntentUri(url: String): Boolean {
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(
                this,
                "No supported UPI application found on this device. Please install Google Pay, PhonePe, or Paytm.",
                Toast.LENGTH_LONG
            ).show()
            true
        } catch (_: Exception) {
            Toast.makeText(this, "Unable to launch UPI app.", Toast.LENGTH_SHORT).show()
            true
        }
    }

    private fun launchGenericScheme(url: String, missingMessage: String): Boolean {
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, missingMessage, Toast.LENGTH_LONG).show()
            true
        } catch (_: Exception) {
            true
        }
    }

    private fun launchAndroidIntent(intentUrl: String): Boolean {
        try {
            val intent = Intent.parseUri(intentUrl, Intent.URI_INTENT_SCHEME)
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            intent.component = null
            intent.selector = null

            if (intent.resolveActivity(packageManager) != null) {
                startActivity(intent)
                return true
            }

            val fallbackUrl = intent.getStringExtra("browser_fallback_url")
            if (!fallbackUrl.isNullOrEmpty()) {
                if (!handleUrlScheme(fallbackUrl, isMainFrame = true, fromPopup = true)) {
                    webView.loadUrl(fallbackUrl)
                }
                return true
            }

            val packageName = intent.`package`
            if (!packageName.isNullOrEmpty()) {
                try {
                    startActivity(
                        Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$packageName"))
                    )
                    return true
                } catch (_: ActivityNotFoundException) {
                    startActivity(
                        Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$packageName"))
                    )
                    return true
                }
            }
        } catch (_: URISyntaxException) {
            // Invalid intent URI ignored safely
        } catch (_: Exception) {
            // Fallback handled safely
        }
        return true
    }

    /**
     * Configures WebView download handling:
     * - Google Drive links delegate to Chrome/Drive app so auth & virus-scan redirects work cleanly.
     * - Direct PDF / Firebase Storage downloads use Android DownloadManager into Downloads folder.
     */
    private fun setupDownloadListener() {
        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            if (!url.isNullOrBlank()) {
                handleSmartDownload(url, userAgent, contentDisposition, mimetype, null)
            } else {
                Toast.makeText(this, "Invalid PDF download link.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun handleSmartDownload(
        url: String,
        userAgent: String?,
        contentDisposition: String?,
        mimeType: String?,
        customFileName: String?
    ) {
        val trimmed = url.trim()
        if (trimmed.startsWith("blob:", ignoreCase = true) || trimmed.startsWith("data:", ignoreCase = true)) {
            Toast.makeText(this, "Please open this PDF using the Drive/Preview button.", Toast.LENGTH_LONG).show()
            return
        }

        // Google Drive URLs (preview/view/download/restricted) may redirect to Google Sign-In or virus-scan HTML.
        // Always delegate them to Chrome / Google Drive app so DownloadManager never saves HTML as a broken PDF.
        if (isGoogleDriveUrl(trimmed)) {
            handlePdfOrDriveUrl(trimmed, preferDownload = isGoogleDriveDownloadUrl(trimmed))
            return
        }

        // Android 9 (API 28) and below require runtime WRITE_EXTERNAL_STORAGE for DownloadManager
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
            != PackageManager.PERMISSION_GRANTED
        ) {
            pendingDownload = PendingDownload(trimmed, userAgent, contentDisposition, mimeType, customFileName)
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE),
                REQUEST_STORAGE_PERMISSION
            )
            return
        }

        enqueueDownloadManager(trimmed, userAgent, contentDisposition, mimeType, customFileName)
    }

    private fun enqueueDownloadManager(
        url: String,
        userAgent: String?,
        contentDisposition: String?,
        mimeType: String?,
        customFileName: String?
    ) {
        try {
            val uri = Uri.parse(url)
            val resolvedMime = if (!mimeType.isNullOrBlank()) mimeType else "application/pdf"
            val rawName = if (!customFileName.isNullOrBlank()) {
                customFileName
            } else {
                URLUtil.guessFileName(url, contentDisposition, resolvedMime)
            }
            val safeName = sanitizeFileName(rawName, resolvedMime)

            val request = DownloadManager.Request(uri).apply {
                setMimeType(resolvedMime)
                setTitle(safeName)
                setDescription("Downloading MKR Academy study material...")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName)

                if (!userAgent.isNullOrBlank()) {
                    addRequestHeader("User-Agent", userAgent)
                }
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrBlank()) {
                    addRequestHeader("Cookie", cookies)
                }
            }

            val downloadManager = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            downloadManager.enqueue(request)
            Toast.makeText(this, "Downloading $safeName...", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            // If DownloadManager fails for any reason, fall back cleanly to external PDF viewer / browser
            openDirectPdfExternally(url)
        }
    }

    private fun sanitizeFileName(input: String, mimeType: String): String {
        var cleaned = input.replace(Regex("[\\\\/:*?\"<>|]"), "_").trim()
        if (cleaned.isEmpty()) cleaned = "MKR_Academy_Note"
        if (mimeType.equals("application/pdf", ignoreCase = true) && !cleaned.lowercase().endsWith(".pdf")) {
            cleaned = "$cleaned.pdf"
        }
        return cleaned.take(120)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_STORAGE_PERMISSION) {
            val pending = pendingDownload
            pendingDownload = null
            if (pending != null) {
                if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                    enqueueDownloadManager(
                        pending.url,
                        pending.userAgent,
                        pending.contentDisposition,
                        pending.mimeType,
                        pending.customFileName
                    )
                } else {
                    // Graceful fallback if user denies storage permission on Android 5–9
                    openDirectPdfExternally(pending.url)
                }
            }
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.onResume()
        }
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        if (::webView.isInitialized) {
            webView.onPause()
        }
        super.onPause()
    }

    override fun onStop() {
        CookieManager.getInstance().flush()
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (::webView.isInitialized) {
            webView.saveState(outState)
        }
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("MKRAcademyAndroid")
        }
        super.onDestroy()
    }
}
