package site.mfd.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import java.time.LocalDate
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject

/**
 * My Fitness Diary for Android: the live web app in a full-screen WebView. The app itself (screens, data, offline
 * cache, sign-in) comes from the website, so every web release reaches this app at once; this shell adds what a
 * browser tab can't: camera permission, outside links in their own apps, Google sign-in, and native notifications
 * (the page talks to the app through the `MFDNative` channel, on the MFD site only; see frontend/lib/native.ts).
 */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var pendingCamera: PermissionRequest? = null
    private var pendingFiles: ValueCallback<Array<Uri>>? = null

    private val cameraPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val request = pendingCamera ?: return@registerForActivityResult
        pendingCamera = null
        if (granted) request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else request.deny()
    }

    // Health Connect: Android's own permission screen for sleep and steps.
    private var pendingHealth: Triple<Int, JavaScriptReplyProxy, Set<String>>? = null
    private val healthPermission = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
        val (id, reply, wanted) = pendingHealth ?: return@registerForActivityResult
        pendingHealth = null
        // Asked to save too: granted only when every one asked for was allowed.
        val ok = if (wanted.isEmpty()) granted.intersect(Health.PERMISSIONS).isNotEmpty() else granted.containsAll(wanted)
        val writable = Health.WRITE.filterValues { granted.contains(it.first()) }.keys
        reply.postMessage(JSONObject().put("id", id).put("granted", ok).put("writable", org.json.JSONArray(writable.toList())).toString())
    }

    // "What's in Health Connect": the same permission screen for the check's kinds, then the count.
    private var pendingCheck: Pair<Int, JavaScriptReplyProxy>? = null
    private val checkPermission = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        val (id, reply) = pendingCheck ?: return@registerForActivityResult
        pendingCheck = null
        lifecycleScope.launch {
            val r = try { Health.check(this@MainActivity) } catch (e: Exception) { JSONObject().put("error", e.javaClass.simpleName) }
            reply.postMessage(r.put("id", id).toString())
        }
    }

    private var pendingEnable: Pair<Int, JavaScriptReplyProxy>? = null
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        val (id, reply) = pendingEnable ?: return@registerForActivityResult
        pendingEnable = null
        finishEnable(id, reply)
    }

    // Export: the page's file (JSON backup, a CSV, or a .zip of CSVs), saved where the user picks (Downloads, Drive…).
    // Text comes as "text", binary files (.zip) as "base64". One picker per file type, so Android suggests the right one.
    private var pendingSave: Triple<ByteArray, Int, JavaScriptReplyProxy>? = null
    private fun saveTo(uri: android.net.Uri?) {
        val (bytes, id, reply) = pendingSave ?: return
        pendingSave = null
        val saved = uri != null && try {
            contentResolver.openOutputStream(uri, "wt")?.use { it.write(bytes) } != null
        } catch (e: Exception) { false }
        reply.postMessage(JSONObject().put("id", id).put("saved", saved).toString())
    }
    private val saveJson = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { saveTo(it) }
    private val saveCsv = registerForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { saveTo(it) }
    private val saveZip = registerForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { saveTo(it) }

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        // Several picked files come as ClipData (parseResult only reads one).
        val clip = result.data?.clipData
        val uris = if (result.resultCode == RESULT_OK && clip != null && clip.itemCount > 0) Array(clip.itemCount) { clip.getItemAt(it).uri }
            else WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        pendingFiles?.onReceiveValue(uris)
        pendingFiles = null
    }

    // MFD AI "Take photo": the camera app saves into a private cache file, handed back to the page when taken.
    private var photoUri: Uri? = null
    private val photoCapture = registerForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val uri = photoUri
        pendingFiles?.onReceiveValue(if (taken && uri != null) arrayOf(uri) else null)
        pendingFiles = null; photoUri = null
    }
    private val photoPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) launchCamera() else { pendingFiles?.onReceiveValue(null); pendingFiles = null }
    }
    private fun takePhoto(): Boolean {
        // The app declares CAMERA (barcodes), so Android requires it for the camera app too.
        if (androidx.core.content.ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) launchCamera()
        else photoPermission.launch(Manifest.permission.CAMERA)
        return true
    }
    private fun launchCamera() {
        try {
            val dir = java.io.File(cacheDir, "photos").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
            val file = java.io.File(dir, "meal-${System.currentTimeMillis()}.jpg")
            photoUri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.photos", file)
            photoCapture.launch(photoUri!!)
        } catch (e: Exception) { pendingFiles?.onReceiveValue(null); pendingFiles = null; photoUri = null }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        web = WebView(this)
        // The page's own process stays as important as MFD itself when out of sight (by default Android marks it
        // unimportant and freezes it): during a workout, WorkoutService keeps MFD running, and the page with it.
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.mfd_bg))
        // The WebView ignores its own padding, so it sits in a container that is padded instead.
        val root = FrameLayout(this).apply { setBackgroundColor(ContextCompat.getColor(this@MainActivity, R.color.mfd_bg)); addView(web) }
        setContentView(root)

        // Android 15+ draws behind the system bars: keep the page clear of them and of the keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        val dark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        WindowInsetsControllerCompat(window, web).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG || BuildConfig.WEB_DEBUG)
        java.io.File(cacheDir, "update.apk").delete() // left by an update that was interrupted
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false // the rest-timer chime
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false) // target=_blank comes back through shouldOverrideUrlLoading
            userAgentString = "$userAgentString MFDAndroid/${BuildConfig.VERSION_NAME}"
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                !isOwnSite(request.url) && openOutside(request.url)
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                // Only the camera, and only for MFD itself (barcode scanning).
                if (!isOwnSite(request.origin) || !request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    request.deny(); return
                }
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                } else {
                    pendingCamera?.deny()
                    pendingCamera = request
                    cameraPermission.launch(Manifest.permission.CAMERA)
                }
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                pendingFiles?.onReceiveValue(null)
                pendingFiles = callback
                // <input capture>: the camera (MFD AI "Take photo"); otherwise the picker, several at once with <input multiple>.
                if (params.isCaptureEnabled) return takePhoto()
                val intent = params.createIntent()
                if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                return try { filePicker.launch(intent); true } catch (e: ActivityNotFoundException) { pendingFiles = null; false }
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "MFDNative", setOf(SITE_ORIGIN)) { _, message, origin, isMainFrame, reply ->
                if (isMainFrame && origin.toString().trimEnd('/') == SITE_ORIGIN) message.data?.let { onPageMessage(it, reply) }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
            }
        })

        val start = signInUrl(intent) ?: openUrl(intent)
        when {
            start != null -> web.loadUrl(start)
            savedInstanceState == null || web.restoreState(savedInstanceState) == null -> web.loadUrl(SITE)
        }
    }

    // The app is already open (singleTask): a sign-in hand-off from Chrome, or a tapped notification, arrives here.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        (signInUrl(intent) ?: openUrl(intent))?.let { web.loadUrl(it) }
    }

    /** A tapped notification: the MFD screen it is about ("/" just brings MFD to the front). */
    private fun openUrl(intent: Intent?): String? {
        val path = intent?.getStringExtra(EXTRA_OPEN)?.takeIf { isAppPath(it) && it != "/" } ?: return null
        intent.removeExtra(EXTRA_OPEN)
        return SITE + path.removePrefix("/")
    }

    // ── Messages from the page (frontend/lib/native.ts) ──────────────────────────────
    private fun onPageMessage(raw: String, reply: JavaScriptReplyProxy) {
        val m = try { JSONObject(raw) } catch (e: Exception) { return }
        val id = m.optInt("id", 0)
        fun answer(o: JSONObject) { if (id != 0) reply.postMessage(o.put("id", id).toString()) }
        when (m.optString("op")) {
            "hello" -> { page = reply; alive = this }
            "notifications" -> answer(JSONObject().put("granted", notificationsOn()).put("blocked", notificationsBlocked()).put("push", pushAvailable()))
            "enable" -> enable(id, reply)
            "token" -> token { answer(JSONObject().put("token", it ?: JSONObject.NULL)) }
            "rest" -> {
                val restId = m.optString("id").takeIf { REST_ID.matches(it) } ?: return
                Notify.resting(this, restId, m.optString("label").take(80), m.optLong("ends"),
                    m.optString("next").take(120).ifEmpty { null }, m.optString("image").take(400).ifEmpty { null },
                    m.optLong("duration").coerceIn(0, 3600), if (m.has("vibrate")) m.optBoolean("vibrate") else null)
            }
            "restOver" -> Notify.restOver(this, m.optString("id").takeIf { REST_ID.matches(it) } ?: return, m.optString("label").take(80))
            "restClear" -> Notify.clearRest(this, m.optBoolean("all"))
            "vibrate" -> if (m.optString("kind") == "record") RestTimer.celebrate(this)
            "appUpdateCheck" -> Thread {
                val info = try { Updater.check() } catch (e: Exception) { null }
                runOnUiThread { answer(JSONObject().put("available", info != null).put("version", info?.version ?: JSONObject.NULL)) }
            }.start()
            "appUpdateInstall" -> {
                val info = Updater.latest ?: return answer(JSONObject().put("started", false))
                answer(JSONObject().put("started", true))
                Updater.install(applicationContext, info) { e ->
                    runOnUiThread {
                        if (e.optString("state") == "needsPermission") {
                            // Android's "Allow from this source" switch for MFD; then the person taps Update again.
                            try { startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))) } catch (x: ActivityNotFoundException) {}
                        }
                        try { reply.postMessage(e.put("event", "appUpdate").toString()) } catch (x: Exception) {}
                    }
                }
            }
            "healthStatus" -> lifecycleScope.launch {
                val availability = Health.availability(this@MainActivity)
                val granted = try { Health.granted(this@MainActivity) } catch (e: Exception) { false }
                val reads = try { Health.readable(this@MainActivity) } catch (e: Exception) { emptyList() }
                val writable = try { Health.writable(this@MainActivity) } catch (e: Exception) { emptySet() }
                answer(JSONObject().put("availability", availability).put("granted", granted).put("reads", org.json.JSONArray(reads)).put("writable", org.json.JSONArray(writable.toList())))
            }
            "healthConnect" -> {
                // Optionally also asks to save "workouts" and/or "food" to Health Connect.
                val write = m.optJSONArray("write")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it in Health.WRITE }.toSet() } ?: emptySet()
                lifecycleScope.launch { connectHealth(id, reply, write) }
            }
            "healthActivities" -> lifecycleScope.launch {
                // Runs, walks and rides from other apps (Training → History offers them with Add).
                val days = m.optLong("days", 14).coerceIn(1, 30)
                answer(try { JSONObject().put("activities", Health.activities(this@MainActivity, days)) } catch (e: Exception) { JSONObject().put("error", e.javaClass.simpleName) })
            }
            "healthCheck" -> lifecycleScope.launch {
                // "What's in Health Connect": asks for read access to every kind first (one Health Connect screen;
                // the person may allow some or none), then counts. Nothing is kept or sent.
                if (Health.availability(this@MainActivity) != "ready") return@launch answer(JSONObject().put("error", "unavailable"))
                val have = try { HealthConnectClient.getOrCreate(this@MainActivity).permissionController.getGrantedPermissions() } catch (e: Exception) { emptySet() }
                if (m.optBoolean("ask") && !have.containsAll(Health.CHECK_PERMISSIONS)) {
                    pendingCheck = Pair(id, reply)
                    try { checkPermission.launch(Health.CHECK_PERMISSIONS) } catch (e: Exception) { pendingCheck = null; answer(JSONObject().put("error", "permission")) }
                } else answer(try { Health.check(this@MainActivity) } catch (e: Exception) { JSONObject().put("error", e.javaClass.simpleName) })
            }
            "healthStepsDebug" -> if (BuildConfig.WEB_DEBUG) lifecycleScope.launch {
                answer(JSONObject().put("days", try { Health.stepsDebug(this@MainActivity, java.time.LocalDate.now().minusDays(7), java.time.LocalDate.now()) } catch (e: Exception) { org.json.JSONArray().put(e.toString()) }))
            }
            "healthSleepDebug" -> if (BuildConfig.WEB_DEBUG) lifecycleScope.launch {
                answer(JSONObject().put("sessions", try { Health.sleepDebug(this@MainActivity, 8) } catch (e: Exception) { org.json.JSONArray().put(e.toString()) }))
            }
            "healthWrite" -> {
                val request = site.mfd.shared.HealthWrite.parse(m, System.currentTimeMillis())
                lifecycleScope.launch {
                    val result = try {
                        val w = Health.write(this@MainActivity, request)
                        JSONObject().put("workouts", w.workouts).put("meals", w.meals).put("removed", w.removed)
                    } catch (e: SecurityException) { JSONObject().put("error", "permission") } catch (e: Exception) { JSONObject().put("error", "write") }
                    answer(result)
                }
            }
            "healthManage" -> {
                // Health Connect's page for MFD's permissions (Android 14+), else Health Connect's settings.
                val intents = listOfNotNull(
                    if (Build.VERSION.SDK_INT >= 34) Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, packageName) else null,
                    Intent("androidx.health.ACTION_HEALTH_CONNECT_SETTINGS"),
                )
                answer(JSONObject().put("opened", intents.any { i -> try { startActivity(i); true } catch (e: Exception) { false } }))
            }
            "healthDisconnect" -> lifecycleScope.launch {
                answer(JSONObject().put("ok", try { Health.disconnect(this@MainActivity); true } catch (e: Exception) { false }))
            }
            "healthRead" -> {
                val from = parseDay(m.optString("from")); val to = parseDay(m.optString("to"))
                if (from == null || to == null) return answer(JSONObject().put("error", "invalid"))
                lifecycleScope.launch {
                    val result = try {
                        val days = org.json.JSONArray()
                        for (d in Health.read(this@MainActivity, from, to)) days.put(JSONObject().put("date", d.date.toString())
                            .put("sleep", d.sleepHours ?: JSONObject.NULL).put("steps", d.steps ?: JSONObject.NULL)
                            .put("restingHr", d.restingHr ?: JSONObject.NULL).put("hrv", d.hrvMs ?: JSONObject.NULL)
                            .put("weightKg", d.weightKg ?: JSONObject.NULL).put("bodyFat", d.bodyFatPct ?: JSONObject.NULL)
                            .put("sleepStages", d.stages?.let { JSONObject().put("deep", it.deep).put("light", it.light).put("rem", it.rem).put("awake", it.awake)
                                .put("start", it.start.toEpochMilli()).put("end", it.end.toEpochMilli()) } ?: JSONObject.NULL))
                        JSONObject().put("days", days)
                    } catch (e: SecurityException) { JSONObject().put("error", "permission") } catch (e: Exception) { JSONObject().put("error", "read") }
                    answer(result)
                }
            }
            "cycleReminders" -> CycleReminders.save(applicationContext, m.optString("plan"))
            "cycleTakenDrain" -> answer(JSONObject().put("taken", CycleReminders.drainTaken(applicationContext)))
            // The page as it is now (its print styles show only the report), through Android's print screen ("Save as PDF").
            "print" -> runOnUiThread {
                val name = m.optString("name").take(60).ifEmpty { "MFD" }
                val ok = try { getSystemService(android.print.PrintManager::class.java).print(name, web.createPrintDocumentAdapter(name), null); true } catch (e: Exception) { false }
                answer(JSONObject().put("ok", ok))
            }
            "healthCycleConnect" -> lifecycleScope.launch {
                if (Health.availability(this@MainActivity) != "ready") return@launch answer(JSONObject().put("granted", false).put("state", Health.availability(this@MainActivity)))
                val have = try { HealthConnectClient.getOrCreate(this@MainActivity).permissionController.getGrantedPermissions() } catch (e: Exception) { emptySet() }
                if (have.containsAll(Health.CYCLE)) answer(JSONObject().put("granted", true))
                else {
                    pendingHealth = Triple(id, reply, Health.CYCLE)
                    try { healthPermission.launch(Health.CYCLE) } catch (e: Exception) { pendingHealth = null; answer(JSONObject().put("granted", false)) }
                }
            }
            "healthCycleRead" -> {
                val from = parseDay(m.optString("from")); val to = parseDay(m.optString("to"))
                if (from == null || to == null || from.isAfter(to) || from.isBefore(to.minusDays(800))) return answer(JSONObject().put("error", "invalid"))
                lifecycleScope.launch {
                    answer(try {
                        val days = org.json.JSONArray()
                        for ((d, flow) in Health.periods(this@MainActivity, from, to)) days.put(JSONObject().put("date", d.toString()).put("flow", flow ?: JSONObject.NULL))
                        JSONObject().put("days", days)
                    } catch (e: SecurityException) { JSONObject().put("error", "permission") } catch (e: Exception) { JSONObject().put("error", "read") })
                }
            }
            "healthHeart" -> {
                // A finished workout's start and end (epoch ms), within the last 30 days.
                val start = m.optLong("from", 0); val end = m.optLong("to", 0); val now = System.currentTimeMillis()
                if (start <= now - 30L * 86_400_000 || end <= start || end > now + 60_000) return answer(JSONObject().put("error", "invalid"))
                lifecycleScope.launch {
                    val result = try {
                        val h = Health.heart(this@MainActivity, java.time.Instant.ofEpochMilli(start), java.time.Instant.ofEpochMilli(end))
                        JSONObject().put("samples", org.json.JSONArray(h.samples.map { org.json.JSONArray(listOf(it.first, it.second)) }))
                            .put("avg", h.avg ?: JSONObject.NULL).put("max", h.max ?: JSONObject.NULL)
                    } catch (e: SecurityException) { JSONObject().put("error", "permission") } catch (e: Exception) { JSONObject().put("error", "read") }
                    answer(result)
                }
            }
            "watchState" -> answer(JSONObject().put("ok", WatchLink.publish(applicationContext, m.optString("json"))))
            "watchStatus" -> lifecycleScope.launch {
                val watches = try { WatchLink.watches(this@MainActivity) } catch (e: Exception) { emptyList() }
                answer(JSONObject().put("watches", org.json.JSONArray(watches.map { JSONObject().put("name", it.first).put("nearby", it.second) })))
            }
            "watchOpen" -> lifecycleScope.launch {
                val asked = try { WatchLink.open(this@MainActivity) } catch (e: Exception) { 0 }
                answer(JSONObject().put("asked", asked))
            }
            "watchDrain" -> { answer(JSONObject().put("commands", WatchLink.drain(applicationContext))); WorkoutService.refresh(applicationContext) }
            "workout" -> WorkoutNote.update(applicationContext, m)
            "save" -> {
                val name = m.optString("name").takeIf { SAVE_NAME.matches(it) } ?: return
                val bytes = if (m.has("base64")) try { android.util.Base64.decode(m.optString("base64"), android.util.Base64.DEFAULT) } catch (e: IllegalArgumentException) { return }
                    else m.optString("text").toByteArray()
                if (bytes.size > MAX_SAVE_BYTES) { answer(JSONObject().put("saved", false)); return }
                pendingSave = Triple(bytes, id, reply)
                val picker = when { name.endsWith(".zip") -> saveZip; name.endsWith(".csv") -> saveCsv; else -> saveJson }
                try { picker.launch(name) } catch (e: ActivityNotFoundException) { pendingSave = null; answer(JSONObject().put("saved", false)) }
            }
        }
    }

    private fun parseDay(s: String): LocalDate? = try {
        LocalDate.parse(s).takeIf { !it.isAfter(LocalDate.now().plusDays(1)) && it.isAfter(LocalDate.now().minusYears(1)) }
    } catch (e: Exception) { null }

    private suspend fun connectHealth(id: Int, reply: JavaScriptReplyProxy, write: Set<String> = emptySet()) {
        fun answer(o: JSONObject) = reply.postMessage(o.put("id", id).toString())
        when (Health.availability(this)) {
            "unsupported" -> answer(JSONObject().put("granted", false).put("state", "unsupported"))
            "install" -> {
                // Android 13 and earlier: Health Connect is an app from the Play Store.
                try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${Health.PROVIDER}&url=healthconnect://onboarding")).setPackage("com.android.vending")) } catch (e: ActivityNotFoundException) {}
                answer(JSONObject().put("granted", false).put("state", "install"))
            }
            else -> {
                val wanted = write.flatMap { Health.WRITE[it].orEmpty() }.toSet()
                val have = try { HealthConnectClient.getOrCreate(this).permissionController.getGrantedPermissions() } catch (e: Exception) { emptySet() }
                val readOk = have.intersect(Health.PERMISSIONS).isNotEmpty()
                if (readOk && have.containsAll(wanted)) answer(JSONObject().put("granted", true).put("writable", org.json.JSONArray(Health.writable(this).toList())))
                else {
                    pendingHealth = Triple(id, reply, wanted)
                    try { healthPermission.launch(Health.PERMISSIONS + wanted) } catch (e: Exception) { pendingHealth = null; answer(JSONObject().put("granted", false)) }
                }
            }
        }
    }

    private fun notificationsOn() = NotificationManagerCompat.from(this).areNotificationsEnabled()
    private val asked get() = getSharedPreferences("app", MODE_PRIVATE).getBoolean("askedNotifications", false)
    /** Off, and Android won't ask again (denied twice, or switched off in settings). */
    private fun notificationsBlocked(): Boolean = !notificationsOn() && (Build.VERSION.SDK_INT < 33 ||
        (asked && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)))
    private fun pushAvailable() = FirebaseApp.getApps(this).isNotEmpty()

    private fun enable(id: Int, reply: JavaScriptReplyProxy) {
        when {
            notificationsOn() -> finishEnable(id, reply)
            notificationsBlocked() -> {
                // Only the phone's settings can turn them back on.
                try { startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)) } catch (e: ActivityNotFoundException) {}
                reply.postMessage(JSONObject().put("id", id).put("granted", false).toString())
            }
            else -> {
                getSharedPreferences("app", MODE_PRIVATE).edit { putBoolean("askedNotifications", true) }
                pendingEnable = id to reply
                notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun finishEnable(id: Int, reply: JavaScriptReplyProxy) {
        val granted = notificationsOn()
        if (!granted) { reply.postMessage(JSONObject().put("id", id).put("granted", false).toString()); return }
        token { reply.postMessage(JSONObject().put("id", id).put("granted", true).put("token", it ?: JSONObject.NULL).toString()) }
    }

    /** This install's Firebase token, or null when Firebase isn't set up or can't be reached. */
    private fun token(done: (String?) -> Unit) {
        if (!pushAvailable()) { done(null); return }
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task -> done(if (task.isSuccessful) task.result else null) }
        } catch (e: Exception) { done(null) }
    }

    /** site.mfd.app://auth?code=... → the site's own sign-in callback, finished in this WebView (it holds the
     *  PKCE verifier cookie; the code alone is useless). Anything else is ignored. */
    private fun signInUrl(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (intent.action != Intent.ACTION_VIEW || data.scheme != "site.mfd.app" || data.host != "auth") return null
        val code = data.getQueryParameter("code") ?: return null
        if (!Regex("^[A-Za-z0-9._~-]{1,512}$").matches(code)) return null
        return SITE + "?code=" + code
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onResume() { super.onResume(); web.onResume(); onScreen = this }
    override fun onPause() {
        onScreen = null
        // During a workout the page isn't paused, so it keeps taking watch sets (see applyWatch); otherwise as before.
        if (!WorkoutService.isRunning()) web.onPause()
        CookieManager.getInstance().flush() // the rest buttons use the session cookie even if MFD is closed
        super.onPause()
    }
    override fun onDestroy() { if (onScreen === this) onScreen = null; if (alive === this) alive = null; page = null; super.onDestroy() }
    private var page: JavaScriptReplyProxy? = null

    private fun isOwnSite(uri: Uri?): Boolean = uri?.scheme == Uri.parse(SITE).scheme && uri?.host == SITE_HOST && (uri.port == Uri.parse(SITE).port)

    /** Links that leave MFD: Android app links (intent://, e.g. ChatGPT/Claude), mail/phone, or a browser tab. */
    private fun openOutside(uri: Uri): Boolean {
        try {
            when (uri.scheme) {
                "intent" -> {
                    val intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME).apply {
                        addCategory(Intent.CATEGORY_BROWSABLE); component = null; selector = null
                    }
                    try { startActivity(intent) } catch (e: ActivityNotFoundException) {
                        intent.getStringExtra("browser_fallback_url")?.let { openOutside(Uri.parse(it)) }
                    }
                }
                "http", "https" -> CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, uri)
                "mailto", "tel" -> startActivity(Intent(Intent.ACTION_VIEW, uri))
                else -> {} // anything else is ignored
            }
        } catch (e: Exception) {
            // A link that can't be opened must never crash the app.
        }
        return true
    }

    companion object {
        /** The MFD website (a test build loads it from the computer, see build.gradle.kts). */
        val SITE: String = BuildConfig.SITE
        val SITE_HOST: String = Uri.parse(SITE).host!!
        val SITE_ORIGIN: String = SITE.trimEnd('/')
        const val EXTRA_OPEN = "open"
        private val REST_ID = Regex("^[\\w:.-]{1,100}$")
        private val SAVE_NAME = Regex("^[\\w.-]{1,100}\\.(json|csv|zip)$")
        private const val MAX_SAVE_BYTES = 50 * 1024 * 1024
        private val APP_PATH = Regex("^/(#/[\\w%./:-]{0,400})?$")

        /** "/", or "/#/<route>": the only places a notification may open. */
        fun isAppPath(path: String) = APP_PATH.matches(path)

        private var onScreen: MainActivity? = null
        /** The open MFD window, on screen or in the background (its page still runs). */
        private var alive: MainActivity? = null

        /**
         * Hands the watch commands waiting in the queue straight into the page (frontend/lib/watch.ts, mfdWatchApply).
         * Out of sight the browser freezes the page after about a minute, so it can't take them itself (no messages,
         * no timers), but a script run this way still runs: the sets are in the workout on this phone at once.
         */
        fun applyWatch() {
            val a = alive ?: return
            a.runOnUiThread {
                val commands = WatchLink.peek(a.applicationContext)
                if (commands.length() == 0) return@runOnUiThread
                a.web.evaluateJavascript("window.mfdWatchApply ? JSON.stringify(window.mfdWatchApply($commands)) : null") { r ->
                    val ids = try { org.json.JSONArray(org.json.JSONTokener(r).nextValue() as? String ?: return@evaluateJavascript) } catch (e: Exception) { return@evaluateJavascript }
                    WatchLink.remove(a.applicationContext, (0 until ids.length()).map { ids.optString(it) }.toSet())
                    WorkoutService.refresh(a.applicationContext)
                }
            }
        }

        /** MFD's page is running (on screen or in the background). */
        fun pageRunning() = alive?.page != null

        /** To the page while MFD is open at all (also in the background); false when it isn't running. */
        fun sendToOpenPage(event: JSONObject): Boolean {
            val page = alive?.page ?: return false
            return try { page.postMessage(event.toString()); true } catch (e: Exception) { false }
        }

        /** To the page, only while MFD is on screen; false otherwise (the caller then acts without it). */
        /** MFD is on screen now (the page chimes and vibrates itself then). */
        fun onScreenNow() = onScreen != null

        fun sendToPage(event: JSONObject): Boolean {
            val page = onScreen?.page ?: return false
            return try { page.postMessage(event.toString()); true } catch (e: Exception) { false }
        }
    }
}
