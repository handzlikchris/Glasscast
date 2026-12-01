package uk.co.reliablesolutions.glassesremote.companion

import kotlin.math.abs

/** A swipe's line in screen pixels. */
data class SwipeLine(val x1: Float, val y1: Float, val x2: Float, val y2: Float)

/**
 * Where a scroll swipe lands. The glasses centre an up/down swipe on their cursor, so with the
 * cursor low in Claude's view a "down" started on its message box and nothing scrolled (2026-12-01:
 * the chat fills only 12-69 % of the frame, the box and its buttons are below). A swipe that would
 * start on something that doesn't scroll is moved, same length and direction, into the scrollable
 * area in the cursor's column (else the biggest one); one already starting on a scrollable area
 * stays where it is. Pure, so it's tested without a phone.
 *
 * Only the inner scrolling areas count: an area that holds another taking a good part of it (a
 * screen-wide wrapper around the chat and the message box) is left out, or a swipe on the box
 * would count as "already on a scrollable area" and stay there (2026-12-01: no swipe was moved).
 *
 * And a text field inside an area cuts it: the field takes the drag (Claude's one scrollable area
 * runs from under its header to the bottom of the screen, message box included, UI dump
 * 2026-12-01). A field in the lower half ends the area at the field's top; one in the upper half
 * (a search bar) starts it below the field.
 */
object ScrollPlacement {
    /** Keeps a moved swipe this far (of the area's height) from the area's edges. */
    private const val MARGIN = 0.08f
    /** An area holding another of at least this share of its size is a wrapper, not a list. */
    private const val WRAPPER_SHARE = 0.4

    /**
     * [scrollables]: the boxes of the app's scrollable areas that scroll up and down, on screen.
     * Sideways swipes and swipes with nothing to move to come back unchanged.
     */
    fun place(swipe: SwipeLine, scrollables: List<Box>, fields: List<Box> = emptyList()): SwipeLine {
        val dy = swipe.y2 - swipe.y1
        if (abs(dy) <= abs(swipe.x2 - swipe.x1)) return swipe
        val areas = inner(scrollables.filter { !it.flat }).map { cut(it, fields) }.filter { !it.flat }
        if (areas.any { it.contains(swipe.x1, swipe.y1) }) return swipe
        val inColumn = areas.filter { swipe.x1 >= it.left && swipe.x1 <= it.right }
        val area = (inColumn.ifEmpty { areas }).maxByOrNull { (it.right - it.left).toLong() * (it.bottom - it.top) } ?: return swipe

        val height = (area.bottom - area.top).toFloat()
        val margin = height * MARGIN
        val length = minOf(abs(dy), height - 2 * margin)
        if (length <= 0f) return swipe
        val centre = ((swipe.y1 + swipe.y2) / 2).coerceIn(area.top + margin + length / 2, area.bottom - margin - length / 2)
        val half = length / 2 * (if (dy > 0) 1 else -1)
        val x = swipe.x1.coerceIn(area.left + 1f, area.right - 1f)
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
