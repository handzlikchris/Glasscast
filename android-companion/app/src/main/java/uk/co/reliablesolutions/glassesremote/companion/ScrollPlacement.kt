package uk.co.reliablesolutions.glassesremote.companion

import kotlin.math.abs

/** A swipe's line in screen pixels. */
data class SwipeLine(val x1: Float, val y1: Float, val x2: Float, val y2: Float)

/**
 * Where a scroll swipe lands: always in the upper middle of the scrolling area, whatever the
 * cursor's height. The glasses centre an up/down swipe on their cursor, and a "down" (finger
 * moving up) starts below it, so with the cursor low in Claude the drag began on something that
 * takes it: the message box, or the band above it (a banner with Dismiss, a queued message).
 * Claude reports all of that as part of its one scrollable area, from under the header to the
 * bottom of the screen, so the layout can't say where the scrolling really ends. Measured on the
 * S25 (2026-12-01, adb swipes in a Claude Code chat): a down swipe starting at y 683 of 1080
 * never scrolled (fast or slow, centre or left); from y 450 it always did.
 *
 * So the swipe keeps its length, direction and column, and moves to centre on [CENTRE_AT] of the
 * area's height. The area is the smallest scrolling area under the cursor (a list inside a page),
 * else the biggest in the cursor's column, else the biggest. Areas that wrap another big one (a
 * screen-wide pager around a list) don't count, and a text field inside an area cuts it (one in
 * the lower half ends the area at the field's top, one in the upper half starts it below).
 * Sideways swipes and screens with nothing scrollable are left alone. Pure, so it's tested
 * without a phone.
 */
object ScrollPlacement {
    /** Keeps a swipe this far (of the area's height) from the area's edges. */
    private const val MARGIN = 0.08f
    /** Where in the area's height the swipe is centred: above the middle, away from the bottom's controls. */
    private const val CENTRE_AT = 0.4f
    /** An area holding another of at least this share of its size is a wrapper, not a list. */
    private const val WRAPPER_SHARE = 0.4

    /**
     * [scrollables]: the boxes of the app's areas that scroll up and down, on screen; [fields]:
     * its text fields. The cursor is taken as the swipe's middle (the glasses centre it there).
     */
    fun place(swipe: SwipeLine, scrollables: List<Box>, fields: List<Box> = emptyList()): SwipeLine {
        val dy = swipe.y2 - swipe.y1
        if (abs(dy) <= abs(swipe.x2 - swipe.x1)) return swipe
        val areas = inner(scrollables.filter { !it.flat }).map { cut(it, fields) }.filter { !it.flat }
        if (areas.isEmpty()) return swipe
        val cx = swipe.x1
        val cy = (swipe.y1 + swipe.y2) / 2
        val area = areas.filter { it.contains(cx, cy) }.minByOrNull(::area)
            ?: areas.filter { cx >= it.left && cx <= it.right }.maxByOrNull(::area)
            ?: areas.maxByOrNull(::area)!!

        val height = (area.bottom - area.top).toFloat()
        val margin = height * MARGIN
        val length = minOf(abs(dy), height - 2 * margin)
        if (length <= 0f) return swipe
        val centre = (area.top + height * CENTRE_AT).coerceIn(area.top + margin + length / 2, area.bottom - margin - length / 2)
        val half = length / 2 * (if (dy > 0) 1 else -1)
        val x = cx.coerceIn(area.left + 1f, area.right - 1f)
        return SwipeLine(x, centre - half, x, centre + half)
    }

    /** [area] less the text fields inside it (see the class comment). */
    fun cut(area: Box, fields: List<Box>): Box {
        var top = area.top
        var bottom = area.bottom
        val middle = (area.top + area.bottom) / 2
        for (f in fields) {
            if (f.flat || f.top < area.top || f.bottom > area.bottom || f.right <= area.left || f.left >= area.right) continue
            if ((f.top + f.bottom) / 2 >= middle) bottom = minOf(bottom, f.top) else top = maxOf(top, f.bottom)
        }
        return Box(area.left, top, area.right, bottom)
    }

    /** The areas that don't wrap another big one (see [WRAPPER_SHARE]). */
    fun inner(areas: List<Box>): List<Box> = areas.filter { outer ->
        areas.none { it !== outer && it != outer && it.within(outer) && area(it) >= WRAPPER_SHARE * area(outer) }
    }

    private fun area(b: Box): Double = (b.right - b.left).toDouble() * (b.bottom - b.top)

    private fun Box.contains(x: Float, y: Float) = x >= left && x < right && y >= top && y < bottom
}
