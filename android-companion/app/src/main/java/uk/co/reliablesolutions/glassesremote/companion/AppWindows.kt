package uk.co.reliablesolutions.glassesremote.companion

/**
 * Which of an app's windows counts. An app often has several on screen: besides its own, the
 * selection handles (80×80), the Copy/Paste toolbar (about 470×95), menus, tooltips and dialogs,
 * each a window of the same app, above it. The glasses' view used to follow the top one, so
 * selecting text filled the display with a selection handle (S25, 2026-12-02).
 */
object AppWindows {
    /** A window smaller than this share of the app's main one is a handle or a toolbar, nothing to look into. */
    private const val SMALL_SHARE = 0.08

    private val Box.area: Long get() = if (flat) 0 else (right - left).toLong() * (bottom - top)

    /** What the glasses see: the app's main (largest) window; its menus and dialogs show on top of it. */
    fun main(topFirst: List<Box>): Int? = topFirst.indices.filter { !topFirst[it].flat }.maxByOrNull { topFirst[it].area }

    /** Where its controls are: the top window, an open dialog or menu included, past handles and toolbars. */
    fun front(topFirst: List<Box>): Int? {
        val largest = topFirst[main(topFirst) ?: return null].area
        return topFirst.indices.firstOrNull { topFirst[it].area >= SMALL_SHARE * largest }
    }

    /** Big enough to be an app's window of its own (a pop-up view, a split-screen half), not a toolbar. */
    fun isView(window: Box, screenWidth: Int, screenHeight: Int): Boolean =
        window.area >= SMALL_SHARE * screenWidth * screenHeight
}
