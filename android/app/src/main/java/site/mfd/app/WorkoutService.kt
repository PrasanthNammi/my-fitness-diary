package site.mfd.app

import android.annotation.SuppressLint
import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.edit
import org.json.JSONObject
import kotlin.math.max

/**
 * "Workout in progress" (2.3): while a workout runs, one notification shows it: its name, the running time, the
 * exercise and set up next, and the sets done as a bar. Rests show in the same notification (RestTimer's countdown,
 * then "Rest over"), and after them the workout again. It is a foreground service, so Android keeps MFD running in
 * the background: sets logged on the watch reach the page (frontend/lib/watch.ts) and go into the workout and the
 * cloud as they arrive, like a native workout app. The page says what to show (frontend/lib/workoutNotification.ts).
 */
object WorkoutNote {
    data class Note(val id: String, val title: String, val startedAt: Long, val exercise: String?, val set: String?,
                    val image: String?, val done: Int, val total: Int)

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("workout", Context.MODE_PRIVATE)

    fun current(ctx: Context): Note? {
        val p = prefs(ctx)
        val id = p.getString("id", null) ?: return null
        return Note(id, p.getString("title", "") ?: "", p.getLong("startedAt", 0), p.getString("exercise", null),
            p.getString("set", null), p.getString("image", null), p.getInt("done", 0), p.getInt("total", 0))
    }

    /** From the page: the running workout, or `active: false` when there is none (finished, discarded). */
    fun update(ctx: Context, m: JSONObject) {
        if (!m.optBoolean("active")) { prefs(ctx).edit { clear() }; ctx.stopService(Intent(ctx, WorkoutService::class.java)); return }
        val id = m.optString("id").take(100).ifEmpty { return }
        val now = System.currentTimeMillis()
        val startedAt = m.optLong("startedAt").takeIf { it in (now - 2 * 86_400_000L)..(now + 60_000) } ?: now
        fun text(k: String, n: Int) = if (m.isNull(k)) null else m.optString(k).take(n).ifEmpty { null }
        prefs(ctx).edit {
            putString("id", id).putString("title", text("title", 80) ?: "Workout").putLong("startedAt", startedAt)
                .putString("exercise", text("exercise", 80)).putString("set", text("set", 40)).putString("image", text("image", 400))
                .putInt("done", m.optInt("done").coerceIn(0, 1000)).putInt("total", m.optInt("total").coerceIn(0, 1000))
        }
        if (WorkoutService.refresh(ctx)) return
        // Started while MFD is on screen (Android doesn't allow it from the background; the page sends again later).
        try { ctx.startForegroundService(Intent(ctx, WorkoutService::class.java)) } catch (e: Exception) {}
    }

    const val CHANNEL = "workout"

    fun build(ctx: Context, n: Note, waiting: Int): Notification {
        val line = when {
            waiting > 0 -> "$waiting from your watch · open MFD"
            n.exercise != null -> listOfNotNull(n.exercise, n.set).joinToString(" · ")
            else -> "All sets done"
        }
        return NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(n.title)
            .setContentText(line)
            .setSubText(if (n.total > 0) "${n.done}/${n.total} sets" else null)
            .setWhen(n.startedAt).setShowWhen(true).setUsesChronometer(true)
            .apply { if (n.total > 0) setProgress(n.total, n.done, false) }
            .setLargeIcon(RestTimer.image(ctx, n.image))
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(Notify.open(ctx, "/#/workout"))
            .build()
    }
}

class WorkoutService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var wake: PowerManager.WakeLock? = null

    // Once a second while a rest runs (its countdown and wavy bar), like RestService; nothing in between.
    private val tick = Runnable { render() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val note = WorkoutNote.current(this)
        if (note == null) { stopSelf(); return START_NOT_STICKY }
        Notify.channels(this)
        ServiceCompat.startForeground(this, RestTimer.NOTIFICATION_ID, WorkoutNote.build(this, note, 0),
            if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0)
        running = this
        // A rest already counting down in its own service: this one takes it over (same notification).
        stopService(Intent(this, RestService::class.java))
        handler.postDelayed({ render() }, 300)
        // Android may stop MFD under memory pressure; it starts this again with the last workout shown.
        return START_STICKY
    }

    /** Draws the rest (while one runs) or the workout. */
    @SuppressLint("MissingPermission") // areNotificationsEnabled covers the Android 13+ permission
    fun render() {
        handler.removeCallbacks(tick)
        val note = WorkoutNote.current(this) ?: run { stopSelf(); return }
        val nm = NotificationManagerCompat.from(this)
        val rest = Notify.current(this)
        val now = System.currentTimeMillis()
        val n = if (rest != null && !rest.over) {
            // Its end: "Rest over" (the alarm's backup), after this returns, since finishing redraws here too.
            if (now >= rest.ends) { handler.post { RestTimer.finish(this) }; return }
            keepAwake(rest.ends - now + 10_000)
            handler.postDelayed(tick, 1000 - now % 1000)
            RestTimer.build(this, rest, now)
        } else {
            wake?.let { if (it.isHeld) it.release() }
            // The picture may still be downloading: draw again once it is there (not over a "Rest over").
            if (rest?.over != true && note.image != null && RestTimer.image(this, note.image) == null) handler.postDelayed(tick, 3000)
            WorkoutNote.build(this, note, if (MainActivity.pageRunning()) 0 else WatchLink.waiting(this))
        }
        if (!nm.areNotificationsEnabled()) return
        try { nm.notify(RestTimer.NOTIFICATION_ID, n) } catch (e: SecurityException) {}
    }

    private fun keepAwake(ms: Long) {
        wake?.let { if (it.isHeld) it.release() }
        wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mfd:workout").apply { acquire(max(1000L, ms)) }
    }

    override fun onDestroy() {
        if (running === this) running = null
        handler.removeCallbacks(tick)
        wake?.let { if (it.isHeld) it.release() }
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    companion object {
        @Volatile private var running: WorkoutService? = null

        /** Redraws the notification when the workout service runs (true), so a rest or its end shows there. */
        fun refresh(ctx: Context): Boolean {
            val s = running ?: return false
            if (Looper.myLooper() == Looper.getMainLooper()) s.render() else s.handler.post { s.render() }
            return true
        }

        fun isRunning() = running != null
    }
}
