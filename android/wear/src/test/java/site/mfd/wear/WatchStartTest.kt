package site.mfd.wear

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Starting on the watch (2.0.5): the workout begins at once with the watch's ids; the phone's copy takes over. */
class WatchStartTest {
    private fun v(w: Double?, r: Int?) = Values(w, r, null, null)
    private val plan = listOf(Block("", "bench", "Bench", "weight_reps", 90, null, 2.5, listOf(
        SetRow("", "normal", false, false, Values.EMPTY, v(80.0, 8), v(77.5, 8)),
        SetRow("", "normal", false, false, Values.EMPTY, v(80.0, 8), null))))
    private fun snap(workout: Workout? = null, applied: Set<String> = emptySet(), withPlan: Boolean = true) =
        Snapshot(applied, "kg", 90, listOf(Routine("r1", "Push", null, listOf("Bench" to 2), if (withPlan) plan else emptyList())), workout, emptyList(), emptyMap())
    private fun start(id: String, routine: String?) = JSONObject().put("v", 1).put("id", id).put("type", if (routine == null) "startEmpty" else "startRoutine")
        .put("at", 5L).put("routine", routine ?: JSONObject.NULL).put("title", if (routine == null) "Workout" else "Push").put("newWorkout", "wNEW").put("startedAt", 5L)
        .put("newBlocks", JSONArray(listOf("bA"))).put("newSets", JSONArray(listOf(JSONArray(listOf("sA", "sB")))))
    private fun log(id: String) = JSONObject().put("v", 1).put("id", id).put("type", "logSet").put("workoutId", "wNEW").put("at", 10L).put("block", "bA").put("set", "sA")

    @Test fun routineStartsAtOnceWithTheWatchIdsAndSetsLogOnIt() {
        val view = Optimistic.view(snap(), listOf(start("c1", "r1"), log("c2")))
        val w = view.workout!!
        assertNull(view.starting)
        assertEquals("wNEW", w.id); assertEquals("Push", w.title); assertEquals(5L, w.startedAt); assertEquals("r1", w.routineId)
        assertEquals(listOf("sA", "sB"), w.blocks[0].sets.map { it.id })
        assertEquals(v(80.0, 8), w.blocks[0].sets[0].v); assertEquals(true, w.blocks[0].sets[0].done)
        assertEquals(v(77.5, 8), w.blocks[0].sets[0].p)
    }

    @Test fun emptyWorkoutStartsAtOnce() {
        val w = Optimistic.view(snap(), listOf(start("c1", null))).workout!!
        assertEquals("wNEW", w.id); assertEquals(0, w.blocks.size)
    }

    @Test fun phoneCopyTakesOverOnceApplied() {
        val phone = Workout("wNEW", "Push", 5L, "r1", listOf(plan[0].copy(id = "bA", sets = plan[0].sets.mapIndexed { i, s -> s.copy(id = listOf("sA", "sB")[i]) })), emptyMap())
        val w = Optimistic.view(snap(phone, setOf("c1")), listOf(start("c1", "r1"), log("c2"))).workout!!
        assertEquals(true, w.blocks[0].sets[0].done) // the phone's copy with the not-yet-applied log on top
    }

    @Test fun withoutDetailsItWaitsForThePhone() {
        val view = Optimistic.view(snap(withPlan = false), listOf(start("c1", "r1")))
        assertNull(view.workout); assertEquals("Push", view.starting)
        val old = JSONObject().put("v", 1).put("id", "c9").put("type", "startEmpty").put("at", 5L) // a start from before 2.0.5
        assertNull(Optimistic.view(snap(), listOf(old)).workout)
    }
}
