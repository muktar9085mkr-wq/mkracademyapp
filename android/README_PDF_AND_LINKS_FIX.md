# Permanent Android APK PDF & External App Handling Fix

## 1. Root Causes Identified
The Android APK uses a native **Android WebView** (`android/MainActivity.kt` / `android/MainActivity.java`), not a TWA.
Google Drive PDFs and external links were failing in the APK due to five root causes:

1. **Missing `setSupportMultipleWindows(true)` & `WebChromeClient.onCreateWindow()`**:
   `target="_blank"` links and `window.open()` calls silently failed or broke redirects instead of routing to Drive, DownloadManager, or external apps. `MainActivity.java` only used an empty `new WebChromeClient()`.
2. **Drive `/preview` Links Excluded & Incorrect Download Routing**:
   `handleUrlScheme` explicitly skipped Google Drive URLs containing `/preview` (`!url.contains("/preview")`). Drive `uc?export=download` links were also sent to the Drive app package instead of Chrome/browser, where Google redirects, virus-scan confirmations, and restricted-file Google Sign-In actually work.
3. **No Android `DownloadManager` Implementation**:
   `setDownloadListener` did not use `DownloadManager` for direct PDF downloads (e.g., Firebase Storage PDFs / `*.pdf`), and `AndroidManifest.xml` lacked API ≤ 28 `WRITE_EXTERNAL_STORAGE` and `POST_NOTIFICATIONS` declarations.
4. **Missing Social App Routing & Android 11+ `<queries>`**:
   WhatsApp, WhatsApp Business, Instagram, Telegram, YouTube, and Facebook HTTPS URLs were not intercepted in `shouldOverrideUrlLoading` or declared in `<queries>`, causing them to load inside WebView instead of opening their native apps (with browser fallback).
5. **Missing `CookieManager` & Third-Party Cookie Persistence + Host-Loose Regex**:
   Third-party cookies were not enabled/flushed (affecting Razorpay, Firebase, and embedded Drive previews), and `getDriveFileId` matched `id=` on non-Google URLs. `openPdfPreview()` also used `<a target="_blank">` without checking `isAndroidWebViewApp()`.

## 2. Files Updated
- `android/AndroidManifest.xml`: Added API-scoped `WRITE_EXTERNAL_STORAGE` (`maxSdkVersion="28"`), `POST_NOTIFICATIONS`, and complete `<queries>` for PDF viewers, Drive/Docs, Chrome, WhatsApp, Instagram, Telegram, YouTube, Facebook, `tel:`, `mailto:`, `http:`, `https:`.
- `android/MainActivity.kt` & `android/MainActivity.java`: Added `setSupportMultipleWindows(true)`, full `WebChromeClient.onCreateWindow()` popup/redirect handler (including `/api/notes/download/:id` redirect resolution), `CookieManager` + third-party cookies + `flush()`, smart `DownloadManager` (with API ≤ 28 runtime permission & graceful fallback), Google Drive `/preview` → `/view` normalization for Drive app, Chrome/browser fallback for download & restricted Drive links, native social app routing with browser fallback, accurate intent error messages, safe `onReceivedError`, and new JS bridge methods (`openExternalUrl`, `downloadFile`, `canHandleDownloads`).
- `src/services/androidBridge.ts`: Added host-aware Drive/PDF classifiers, `/preview` → `/view` external normalization, `openExternalUrlInAndroid()`, and `downloadFileInAndroid()`.
- `src/services/downloadService.ts`: Tightened `getDriveFileId()` to Google hosts only, preserved non-Drive URLs in `getDriveDirectDownloadUrl()`, and updated `openPdfPreview()` and `triggerFileDownload()` to use the native Android bridge inside the APK.
- `src/components/student/MobileMediaCarousel.tsx`: Routes YouTube and Google Drive slide taps through the native Android bridge inside the APK.
- `src/components/student/FreePdfsView.tsx` & `src/components/student/MyPurchasesView.tsx`: Reused host-aware Drive helpers and added an Android-only quick fallback bar above the embedded PDF `<iframe>`.

## 3. Android Studio Rebuild & Real-Device Testing Checklist
Because this cloud container does not have Android Studio / Android SDK / emulator installed, copy the updated files into your Android Studio project (`app/src/main/AndroidManifest.xml` and `app/src/main/java/com/mkr/academy/MainActivity.kt` **or** `MainActivity.java` — keep only the one your project uses), rebuild the APK, and verify on a real Android device:

1. **Google Drive PDF Preview** (public file): Tap **Preview** / **Read Online** → opens smoothly in Google Drive app (or Chrome if Drive is uninstalled).
2. **Google Drive PDF Download** (`uc?export=download`): Tap **Download PDF** / **Open in Drive** → completes via Drive/Chrome without saving an HTML error page.
3. **Restricted Google Drive PDF**: Prompts the user's own Google account in Drive/Chrome without bypassing permissions.
4. **Direct / Firebase Storage PDF**: Enqueues via Android `DownloadManager` and appears in the device's **Downloads** folder with a completion notification.
5. **Multiple PDFs & `target="_blank"` / `window.open()`**: Test multi-chapter purchased notes, Free PDFs, and Homepage Media carousel slides; verify no dead taps and main app screen stays intact when returning.
6. **External Social Apps**: Test WhatsApp (`wa.me`), Instagram, Telegram (`t.me`), YouTube (watch & channel links), and Facebook with each app both installed (opens native app) and uninstalled (opens default browser).
7. **Core Flows Regression**: Test Firebase login/registration, Firestore notes loading, Razorpay checkout + UPI Intent (GPay/PhonePe/Paytm), Admin Panel, and app close → reopen session persistence.
