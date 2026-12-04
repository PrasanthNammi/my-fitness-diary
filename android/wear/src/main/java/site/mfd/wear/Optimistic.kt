package site.mfd.wear

import org.json.JSONObject

/** What the screens show: the phone's snapshot plus watch actions the phone hasn't applied yet. */
data class View(val workout: Workout?, val starting: String?, val ended: String? = null, val today: Today = Today())

/** Quick logs not applied yet, on top of the phone's numbers for today (so taps show at once). */
fun todayWith(t: Today, pending: List<JSONObject>, foods: List<WatchFood>): Today = pending.fold(t) { x, c ->
    when (c.optString("type")) {
        "water" -> x.copy(waterMl = maxOf(0, x.waterMl + c.optInt("ml")))
        "weighIn" -> x.copy(lastWeightKg = c.optDouble("kg"))
        "foodRelog" -> foods.firstOrNull { it.ref == c.optString("ref") }?.let { f ->
            // The watch logs a food in its listed unit, so energy is amount × per-unit.
            val k = c.optDouble("amount")
            x.copy(kcalEaten = x.kcalEaten + Math.round(f.kcalPerUnit * k).toInt(), protein = x.protein + Math.round(f.proteinPerUnit * k).toInt())
        } ?: x
        "checkin" -> x.copy(energy = c.optInt("energy").takeIf { it > 0 } ?: x.energy, soreness = c.optInt("soreness").takeIf { it > 0 } ?: x.soreness)
        else -> x
    }
}

object Optimistic {
    /** A workout started on the watch (2.0.5): it begins at once with the watch's own ids, which the phone takes over
     *  when it hears of it, so everything logged meanwhile fits. Null when the start carries no ids. */
    fun started(c: JSONObject, s: Snapshot?): Workout? {
        val id = c.optString("newWorkout").ifEmpty { return null }
        val routineId = c.optString("routine").takeIf { it.isNotEmpty() && !c.isNull("routine") }
        val plan = if (routineId == null) emptyList() else s?.routines?.firstOrNull { it.id == routineId }?.plan?.takeIf { it.isNotEmpty() } ?: return null
        val blockIds = c.optJSONArray("newBlocks"); val setIds = c.optJSONArray("newSets")
        val blocks = plan.mapIndexed { i, b ->
            val ids = setIds?.optJSONArray(i)
            b.copy(id = blockIds?.optString(i).orEmpty().ifEmpty { "$id:$i" }, sets = b.sets.mapIndexed { k, x -> x.copy(id = ids?.optString(k).orEmpty().ifEmpty { "$id:$i:$k" }) })
        }
        return Workout(id, c.optString("title").ifEmpty { "Workout" }, c.optLong("startedAt", c.optLong("at")), routineId, blocks,
            blocks.associate { it.id to Timer(null, it.restSec) })
    }

    fun view(s: Snapshot?, outbox: List<JSONObject>): View {
        // The phone's workout (or one started here that the phone hasn't taken yet) with the watch's not-yet-applied
        // actions on top, in order.
        val unapplied = outbox.filter { it.optString("id") !in (s?.applied ?: emptySet()) }
        val start = unapplied.lastOrNull { it.optString("type").startsWith("start") }
        val workout = (s?.workout ?: start?.let { started(it, s) })?.let { w -> unapplied.fold(w) { acc, c -> Engine.apply(acc, c) } }
        // A start the watch can't show by itself (an older phone): "Starting…" instead of the start buttons.
        val starting = if (workout == null && start != null)
            s?.routines?.firstOrNull { it.id == start.optString("routine") }?.name ?: "workout" else null
        // Finished or discarded here and not applied yet: the workout is over on the watch already.
        val end = workout?.let { w -> outbox.lastOrNull { (it.optString("type") == "finish" || it.optString("type") == "discard") && it.optString("workoutId") == w.id && it.optString("id") !in (s?.applied ?: emptySet()) } }
        val pending = outbox.filter { it.optString("id") !in (s?.applied ?: emptySet()) }
        val today = s?.let { todayWith(it.today, pending, it.foods) } ?: Today()
        if (end != null) return View(null, null, if (end.optString("type") == "finish") "Workout saved" else "Workout discarded", today)
        val ended = outbox.lastOrNull { it.optString("type") == "finish" && it.optString("id") !in (s?.applied ?: emptySet()) }?.let { "Workout saved" }
        return View(workout, starting, ended, today)
    }
}
