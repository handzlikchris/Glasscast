package uk.co.reliablesolutions.glassesremote.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Sizes from the S25's stats log (2026-12-02), square screen. */
class AppWindowsTest {
    private val app = Box(0, 0, 1080, 1080)
    private val handle = Box(300, 500, 380, 580)
    private val toolbar = Box(200, 380, 672, 475)
    private val menu = Box(600, 100, 995, 913)

    @Test
    fun selecting_text_keeps_the_view_on_the_app() {
        assertEquals(3, AppWindows.main(listOf(toolbar, handle, handle, app)))
        assertEquals(1, AppWindows.main(listOf(menu, app)))
        assertEquals(0, AppWindows.main(listOf(app)))
    }

    @Test
    fun controls_come_from_an_open_menu_but_not_from_handles_or_the_toolbar() {
        assertEquals(2, AppWindows.front(listOf(toolbar, handle, app)))
        assertEquals(0, AppWindows.front(listOf(menu, app)))
        assertEquals(1, AppWindows.front(listOf(handle, menu, app)))
    }

    @Test
    fun a_pop_up_view_or_a_split_half_is_followed_a_toolbar_is_not() {
        assertTrue(AppWindows.isView(Box(0, 0, 1080, 540), 1080, 1080))
        assertTrue(AppWindows.isView(Box(192, 152, 887, 733), 1080, 1080))
        assertFalse(AppWindows.isView(toolbar, 1080, 1080))
        assertFalse(AppWindows.isView(handle, 1080, 1080))
    }

    @Test
    fun no_window_at_all() {
        assertNull(AppWindows.main(emptyList()))
        assertNull(AppWindows.front(listOf(Box(0, 0, 0, 0))))
    }
}
