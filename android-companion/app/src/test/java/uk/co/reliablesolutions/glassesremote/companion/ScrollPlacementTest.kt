package uk.co.reliablesolutions.glassesremote.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ScrollPlacementTest {
    /** Claude at 1080×1080 (fixture claude-code-session): the chat at 12-69 %, the message box below. */
    private val chat = Box(0, 130, 1080, 745)

    /** Claude's real tree (UI dump, S25, 2026-12-01): one area to the bottom, the message box inside. */
    private val claudeArea = Box(0, 219, 1080, 1080)
    private val claudeBox = Box(58, 763, 1022, 859)

    @Test
    fun a_down_swipe_from_a_low_cursor_runs_in_the_upper_middle_of_the_chat() {
        // Cursor at 0.85 (on the box): the glasses' "down" runs from 0.95 up to 0.69.
        val placed = ScrollPlacement.place(SwipeLine(540f, 1026f, 540f, 743f), listOf(chat))
        assertEquals(540f, placed.x1)
        assertEquals(283f, placed.y1 - placed.y2, 0.5f) // same length, same direction (finger up)
        assertEquals(130f + 0.4f * 615f, (placed.y1 + placed.y2) / 2, 0.5f)
    }

    @Test
    fun claude_down_swipes_start_well_above_the_band_that_takes_the_drag() {
        // Measured: a down swipe starting at y 683 never scrolled, from y 450 it did. Wherever the
        // cursor is (in the chat or on the box), the swipe now starts above ~650.
        for (cursorY in listOf(300f, 600f, 700f, 900f)) {
            val swipe = SwipeLine(540f, cursorY + 141.5f, 540f, cursorY - 141.5f)
            val placed = ScrollPlacement.place(swipe, listOf(claudeArea), listOf(claudeBox))
            assertTrue("cursor $cursorY: start ${placed.y1}", placed.y1 < 600f)
            assertTrue(placed.y2 >= 219f)
            assertEquals(283f, placed.y1 - placed.y2, 0.5f)
        }
    }

    @Test
    fun an_up_swipe_keeps_its_direction() {
        val placed = ScrollPlacement.place(SwipeLine(300f, 60f, 300f, 343f), listOf(chat))
        assertTrue(placed.y2 > placed.y1)
        assertTrue(placed.y1 >= 130f)
    }

    @Test
    fun a_swipe_longer_than_the_area_shrinks_to_fit_it() {
        val small = Box(0, 400, 1080, 600)
        val placed = ScrollPlacement.place(SwipeLine(540f, 900f, 540f, 300f), listOf(small))
        assertTrue(placed.y1 <= 600f && placed.y2 >= 400f)
        assertEquals(168f, placed.y1 - placed.y2, 0.5f) // 200 less two margins of 16
    }

    @Test
    fun a_small_list_under_the_cursor_wins_over_the_page() {
        val page = Box(0, 100, 1080, 1000)
        val list = Box(100, 500, 900, 800) // under a third of the page: not a wrapper's content
        val placed = ScrollPlacement.place(SwipeLine(500f, 750f, 500f, 550f), listOf(page, list))
        assertTrue(placed.y1 <= 800f && placed.y2 >= 500f)
    }

    @Test
    fun the_area_in_the_cursors_column_wins_over_a_bigger_one_elsewhere() {
        val left = Box(0, 100, 300, 1000)
        val right = Box(400, 100, 1080, 1000)
        val placed = ScrollPlacement.place(SwipeLine(200f, 1050f, 200f, 800f), listOf(right, left))
        assertEquals(200f, placed.x1)
    }

    @Test
    fun a_screen_wide_wrapper_around_the_list_doesnt_count() {
        val wrapper = Box(0, 0, 1080, 1080)
        val placed = ScrollPlacement.place(SwipeLine(540f, 1026f, 540f, 743f), listOf(wrapper, chat))
        assertTrue(placed.y1 < 745f && placed.y2 > 130f)
    }

    @Test
    fun a_small_scroller_inside_the_chat_leaves_the_chat_in_play() {
        val codeBlock = Box(40, 300, 1040, 420)
        assertEquals(listOf(chat, codeBlock), ScrollPlacement.inner(listOf(chat, codeBlock)))
    }

    @Test
    fun text_fields_cut_the_area_they_sit_in() {
        assertEquals(Box(0, 219, 1080, 763), ScrollPlacement.cut(claudeArea, listOf(claudeBox)))
        assertEquals(Box(0, 200, 1080, 1080), ScrollPlacement.cut(Box(0, 100, 1080, 1080), listOf(Box(20, 110, 1060, 200))))
    }

    @Test
    fun sideways_swipes_and_screens_with_nothing_scrollable_are_left_alone() {
        val sideways = SwipeLine(800f, 1000f, 200f, 1000f)
        assertEquals(sideways, ScrollPlacement.place(sideways, listOf(chat)))
        val down = SwipeLine(540f, 1026f, 540f, 743f)
        assertEquals(down, ScrollPlacement.place(down, emptyList()))
    }
}
