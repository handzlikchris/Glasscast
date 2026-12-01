package uk.co.reliablesolutions.glassesremote.companion

import android.util.Log
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.temporal.ChronoUnit

/**
 * The phone's stats log, the phone-mode counterpart of the PC's (CLAUDE.md, "Measuring on the
 * device"): one JSON line per second per side and one per event, in
 * `Android/data/<package>/files/stats/stats-yyyy-MM-dd.jsonl` on the phone (`adb pull` it).
 * `kind` is `phone` (SenderStats), `glasses` (their `stats` message) or `event`. Only numbers and
 * fixed names: never text, app names or anything from the screen. Files older than [KEEP_DAYS] go.
 */
class StatsLog(private val dir: File?, private val session: String) {
    companion object {
        private const val TAG = "StatsLog"
        private const val KEEP_DAYS = 14L
    }

    init {
        runCatching {
            val oldest = LocalDate.now().minusDays(KEEP_DAYS).toString()
            dir?.listFiles { f -> f.name.startsWith("stats-") && f.name.removePrefix("stats-").take(10) < oldest }
                ?.forEach { it.delete() }
        }
    }

    fun write(kind: String, fields: Map<String, Any?>) {
        val d = dir ?: return
        val line = JSONObject()
            .put("t", OffsetDateTime.now().truncatedTo(ChronoUnit.MILLIS).toString())
            .put("session", session)
            .put("kind", kind)
        for ((k, v) in fields) line.put(k, v ?: JSONObject.NULL)
        try {
            d.mkdirs()
            FileOutputStream(File(d, "stats-${LocalDate.now()}.jsonl"), true).use {
                it.write((line.toString() + "\n").toByteArray(Charsets.UTF_8))
            }
        } catch (e: Exception) {
            Log.w(TAG, "can't write the stats log: ${e.javaClass.simpleName}")
        }
    }

    fun event(name: String, vararg fields: Pair<String, Any?>) = write("event", linkedMapOf<String, Any?>("event" to name).apply { putAll(fields) })
}
