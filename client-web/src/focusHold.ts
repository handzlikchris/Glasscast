// Moves focus for the user and holds it briefly: the glasses reset focus right after a Back (which
// opens the phone bar or an app's grid) and when the composer closes. A swipe in the meantime lets
// go, and so does leaving the place it was for (`wanted`), or the next hold.
//
// Focus that lands elsewhere is put back within the same event, so before anything is painted: put
// back later, the outline was seen jumping (user, 2026-12-02). A text box is only looked at again a
// moment later, as it always was: the composer may take its focus while it opens.

const LOOK_AGAIN_MS = [50, 150, 300, 500, 800];
const HOLD_MS = 900;

/** Returns a holder: one hold at a time, or two would pull the focus to and fro for ever. */
export function focusHolder(): (el: HTMLElement, wanted?: () => boolean) => void {
  let release = () => {};

  return (el, wanted = () => true) => {
    release();
    let held = true;
    const restore = () => {
      if (held && wanted() && el.isConnected && document.activeElement !== el) el.focus({ preventScroll: true });
    };
    const onFocusIn = (e: FocusEvent) => {
      if (e.target !== el) restore();
    };
    const onFocusOut = (e: FocusEvent) => {
      // To nothing at all (the page itself); another element gets its own focusin.
      if (e.relatedTarget === null) queueMicrotask(restore);
    };
    const timers = [...LOOK_AGAIN_MS.map((ms) => setTimeout(restore, ms)), setTimeout(() => release(), HOLD_MS)];
    // On the window, so it lets go before the page's own key handling moves the focus.
    const letGo = () => release();
    window.addEventListener('keydown', letGo, true);
    if (!(el instanceof HTMLTextAreaElement)) {
      document.addEventListener('focusin', onFocusIn, true);
      document.addEventListener('focusout', onFocusOut, true);
    }
    release = () => {
      held = false;
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', letGo, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      release = () => {};
    };
    el.focus({ preventScroll: true });
  };
}
