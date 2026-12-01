package uk.co.reliablesolutions.glassesremote.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.math.BigInteger

class SenderStatsTest {
    private fun report(bytes: Long, packets: Long, encoded: Long, sent: Long, encodeS: Double, sendDelayS: Double, qp: Long, frames: Long) = listOf(
        StatEntry(
            "OT1", "outbound-rtp",
            mapOf(
                "kind" to "video",
                // uint64 counters come as BigInteger from libwebrtc's Java stats.
                "bytesSent" to BigInteger.valueOf(bytes),
                "packetsSent" to packets,
                "framesEncoded" to encoded,
                "framesSent" to sent,
                "totalEncodeTime" to encodeS,
                "totalPacketSendDelay" to sendDelayS,
                "qpSum" to BigInteger.valueOf(qp),
                "targetBitrate" to 1_500_000.0,
                "qualityLimitationReason" to "bandwidth",
                "hugeFramesSent" to 2L,
                "keyFramesEncoded" to 1L,
                "nackCount" to 3L,
                "pliCount" to 0L,
                "retransmittedBytesSent" to BigInteger.valueOf(12_000),
                "frameWidth" to 600L,
                "frameHeight" to 600L,
            ),
        ),
        StatEntry("S1", "media-source", mapOf("kind" to "video", "frames" to frames)),
        StatEntry("R1", "remote-inbound-rtp", mapOf("kind" to "video", "fractionLost" to 0.02, "roundTripTime" to 0.05)),
        StatEntry("T1", "transport", mapOf("selectedCandidatePairId" to "CP1")),
        StatEntry("CP1", "candidate-pair", mapOf("availableOutgoingBitrate" to 2_400_000.0, "currentRoundTripTime" to 0.018)),
    )

    @Test
    fun turns_counters_into_rates_and_per_frame_times() {
        val stats = SenderStats()
        stats.next(report(0, 0, 0, 0, 0.0, 0.0, 0, 0), 1_000)
        val s = stats.next(report(250_000, 200, 30, 30, 0.15, 4.0, 900, 40), 2_000)
        assertEquals(40.0, s["captureFps"])
        assertEquals(30.0, s["encodedFps"])
        assertEquals(2000.0, s["kbps"])
        assertEquals(1500.0, s["targetKbps"])
        assertEquals(2400.0, s["availKbps"])
        assertEquals(8.3, s["frameKb"])
        assertEquals(5.0, s["encodeMs"])
        assertEquals(20.0, s["pacerMs"])
        assertEquals(30.0, s["qp"])
        assertEquals(2, s["limit"])
        assertEquals(2L, s["hugeFrames"])
        assertEquals(12.0, s["resentKb"])
        assertEquals(2.0, s["lossPct"])
        assertEquals(18.0, s["rttMs"])
        assertEquals(600L, s["width"])
    }

    @Test
    fun first_call_has_no_rates_and_nothing_sent_gives_no_per_frame_time() {
        val stats = SenderStats()
        val first = stats.next(report(0, 0, 0, 0, 0.0, 0.0, 0, 0), 1_000)
        assertNull(first["kbps"])
        assertNull(first["encodeMs"])
        assertEquals(1500.0, first["targetKbps"])
        val still = stats.next(report(0, 0, 0, 0, 0.0, 0.0, 0, 0), 2_000)
        assertEquals(0.0, still["kbps"])
        assertNull(still["encodeMs"])
    }

    @Test
    fun without_a_video_stream_everything_is_empty() {
        val s = SenderStats().next(listOf(StatEntry("A", "outbound-rtp", mapOf("kind" to "audio"))), 0)
        assertNull(s["targetKbps"])
        assertNull(s["limit"])
        assertNull(s["rttMs"])
    }
}
