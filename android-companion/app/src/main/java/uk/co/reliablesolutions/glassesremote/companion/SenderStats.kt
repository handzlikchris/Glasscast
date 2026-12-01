package uk.co.reliablesolutions.glassesremote.companion

/** One entry of a getStats report: its type and members (libwebrtc gives numbers as Integer, Long, Double or BigInteger). */
data class StatEntry(val id: String, val type: String, val members: Map<String, Any?>)

/**
 * The phone's side of the video, one line a second for the stats log: what was captured, encoded
 * and sent, how long the pacer held packets, what libwebrtc's bandwidth estimate allowed, and why it
 * held quality back. Rates and per-frame times are over the last second; counts named so are
 * session totals. Only numbers (architecture/phone-mode.md, "Measuring").
 */
class SenderStats {
    private class Snapshot(
        val atMs: Long,
        val bytesSent: Double,
        val packetsSent: Double,
        val framesEncoded: Double,
        val framesSent: Double,
        val totalEncodeTime: Double,
        val totalPacketSendDelay: Double,
        val qpSum: Double,
        val sourceFrames: Double,
    )

    private var last: Snapshot? = null

    /** The figures since the previous call; the first call gives totals and instant values only. */
    fun next(entries: Collection<StatEntry>, atMs: Long): LinkedHashMap<String, Number?> {
        val byId = entries.associateBy { it.id }
        val out = entries.firstOrNull { it.type == "outbound-rtp" && it.members["kind"] == "video" }?.members.orEmpty()
        val source = entries.firstOrNull { it.type == "media-source" && it.members["kind"] == "video" }?.members.orEmpty()
        val remote = entries.firstOrNull { it.type == "remote-inbound-rtp" && it.members["kind"] == "video" }?.members.orEmpty()
        val pairId = entries.firstOrNull { it.type == "transport" }?.members?.get("selectedCandidatePairId") as? String
        val pair = (pairId?.let { byId[it] } ?: entries.firstOrNull {
            it.type == "candidate-pair" && it.members["nominated"] == true && it.members["state"] == "succeeded"
        })?.members.orEmpty()

        val now = Snapshot(
            atMs,
            num(out, "bytesSent") ?: 0.0,
            num(out, "packetsSent") ?: 0.0,
            num(out, "framesEncoded") ?: 0.0,
            num(out, "framesSent") ?: 0.0,
            num(out, "totalEncodeTime") ?: 0.0,
            num(out, "totalPacketSendDelay") ?: 0.0,
            num(out, "qpSum") ?: 0.0,
            num(source, "frames") ?: 0.0,
        )
        val prev = last
        last = now
        val seconds = prev?.let { (now.atMs - it.atMs) / 1000.0 }?.takeIf { it > 0 }

        fun rate(get: (Snapshot) -> Double): Double? = if (prev == null || seconds == null) null else (get(now) - get(prev)) / seconds
        fun per(get: (Snapshot) -> Double, count: (Snapshot) -> Double, scale: Double): Double? {
            if (prev == null) return null
            val n = count(now) - count(prev)
            return if (n > 0) (get(now) - get(prev)) / n * scale else null
        }

        return linkedMapOf(
            "captureFps" to r(rate { it.sourceFrames }),
            "encodedFps" to r(rate { it.framesEncoded }),
            "sentFps" to r(rate { it.framesSent }),
            "kbps" to r(rate { it.bytesSent }?.let { it * 8 / 1000 }),
            "targetKbps" to r(num(out, "targetBitrate")?.let { it / 1000 }),
            "availKbps" to r(num(pair, "availableOutgoingBitrate")?.let { it / 1000 }),
            "frameKb" to r(per({ it.bytesSent }, { it.framesSent }, 1.0 / 1000)),
            "encodeMs" to r(per({ it.totalEncodeTime }, { it.framesEncoded }, 1000.0)),
            "pacerMs" to r(per({ it.totalPacketSendDelay }, { it.packetsSent }, 1000.0)),
            "qp" to r(per({ it.qpSum }, { it.framesEncoded }, 1.0)),
            "limit" to LIMITS[out["qualityLimitationReason"]],
            "hugeFrames" to num(out, "hugeFramesSent")?.toLong(),
            "keyframes" to num(out, "keyFramesEncoded")?.toLong(),
            "nacks" to num(out, "nackCount")?.toLong(),
            "plis" to num(out, "pliCount")?.toLong(),
            "resentKb" to r(num(out, "retransmittedBytesSent")?.let { it / 1000 }),
            "lossPct" to r(num(remote, "fractionLost")?.let { it * 100 }),
            "rttMs" to r((num(pair, "currentRoundTripTime") ?: num(remote, "roundTripTime"))?.let { it * 1000 }),
            "width" to num(out, "frameWidth")?.toLong(),
            "height" to num(out, "frameHeight")?.toLong(),
        )
    }

    companion object {
        /** qualityLimitationReason as a number: what held the encoder's quality back. */
        val LIMITS = mapOf("none" to 0, "cpu" to 1, "bandwidth" to 2, "other" to 3)

        private fun num(members: Map<String, Any?>, name: String): Double? =
            (members[name] as? Number)?.toDouble()?.takeIf { it.isFinite() }

        private fun r(v: Double?): Double? = v?.let { Math.round(it * 10) / 10.0 }
    }
}
