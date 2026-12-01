package uk.co.reliablesolutions.glassesremote.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class ScrollPlacementTest {
    /** Claude at 1080×1080 (fixture claude-code-session): the chat at 12-69 %, the message box below. */
    private val chat = Box(0, 130, 1080, 745)

    @Test
    fun a_down_swipe_starting_on_the_message_box_moves_into_the_chat() {
        // Cursor at 0.85 (on the box): the glasses' "down" runs from 0.95 up to 0.69.
        val placed = ScrollPlacement.place(SwipeLine(540f, 1026f, 540f, 743f), listOf(chat))
        assertEquals(540f, placed.x1)
        assertEquals(283f, placed.y1 - placed.y2, 0.5f) // same length, same direction (finger up)
        assertEquals(true, placed.y1 < 745f && placed.y2 > 130f) // all inside the chat
    }

    @Test
    fun a_swipe_already_starting_in_the_chat_stays_put() {
        val swipe = SwipeLine(540f, 600f, 540f, 317f)
        assertEquals(swipe, ScrollPlacement.place(swipe, listOf(chat)))
    }

    @Test
    fun an_up_swipe_on_the_header_moves_down_into_the_chat_keeping_its_direction() {
        val placed = ScrollPlacement.place(SwipeLine(300f, 60f, 300f, 343f), listOf(chat))
        assertEquals(true, placed.y2 > placed.y1)
        assertEquals(true, placed.y1 >= 130f)
    }

    @Test
    fun a_swipe_longer_than_the_area_shrinks_to_fit_it() {
        val small = Box(0, 400, 1080, 600)
        val placed = ScrollPlacement.place(SwipeLine(540f, 900f, 540f, 300f), listOf(small))
        assertEquals(true, placed.y1 <= 600f && placed.y2 >= 400f)
        assertEquals(168f, placed.y1 - placed.y2, 0.5f) // 200 less two margins of 16
    }

    @Test
    fun the_area_in_the_cursors_column_wins_over_a_bigger_one_elsewhere() {
        val left = Box(0, 100, 300, 1000)
        val right = Box(400, 100, 1080, 1000)
        val placed = ScrollPlacement.place(SwipeLine(200f, 1050f, 200f, 800f), listOf(right, left))
        assertEquals(200f, placed.x1)
    }

    @Test
    fun a_screen_wide_wrapper_around_chat_and_box_doesnt_count_as_the_place_to_scroll() {
        val wrapper = Box(0, 0, 1080, 1080)
        val placed = ScrollPlacement.place(SwipeLine(540f, 1026f, 540f, 743f), listOf(wrapper, chat))
        assertEquals(true, placed.y1 < 745f && placed.y2 > 130f)
    }

    @Test
    fun a_small_scroller_inside_the_chat_leaves_the_chat_in_play() {
        val codeBlock = Box(40, 300, 1040, 420)
        assertEquals(listOf(chat, codeBlock), ScrollPlacement.inner(listOf(chat, codeBlock)))
        val placed = ScrollPlacement.place(SwipeLine(540f, 1026f, 540f, 743f), listOf(chat, codeBlock))
        assertEquals(true, placed.y1 < 745f && placed.y2 > 130f)
    }

    @Test
    fun claudes_one_area_down_to_the_bottom_is_cut_at_its_message_box() {
        // Claude's real tree (UI dump, 2026-12-01): one scrollable area from under the header to the
        // bottom of the screen, the message box inside it.
        val area = Box(0, 219, 1080, 1080)
        val box = Box(58, 763, 1022, 859)
        val placed = ScrollPlacement.place(SwipeLine(540f, 1026f, 540f, 743f), listOf(area), listOf(box))
        assertEquals(true, placed.y1 <= 763f && placed.y2 >= 219f)
        assertEquals(283f, placed.y1 - placed.y2, 0.5f)
        // Started above the box, in the chat: left alone.
        val inChat = SwipeLine(540f, 600f, 540f, 317f)
        assertEquals(inChat, ScrollPlacement.place(inChat, listOf(area), listOf(box)))
    }

    @Test
    fun a_search_field_at_the_top_starts_the_area_below_it() {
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
