/**
 * Dialog keyboard semantics, in one place: Escape closes, Tab stays inside, focus comes back.
 *
 * [UI-20] was reported fixed three times and was only ever fixed once. `BulkRenderModal` grew a real
 * focus trap; the CSV importer and the Control Center each added Escape and `aria-modal` and stopped
 * there, so tabbing past the last button still walked focus into the timeline behind the overlay —
 * the same symptom under a claim that it had been dealt with. The importer also never gave focus
 * back to whatever opened it.
 *
 * A hook rather than three copies, because three copies is how the three drifted apart.
 */

import { useEffect } from 'react';
import type { RefObject } from 'react';

/**
 * Everything the browser will focus. `:not([disabled])` matters: a trap that wraps onto a disabled
 * CUT button focuses nothing and the next Tab escapes the dialog entirely.
 */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialogKeys(
  open: boolean,
  panelRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  useEffect(() => {
    if (!open) return;

    const restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    panel?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      const dialog = panelRef.current;
      if (!dialog) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        // Stopped here so a drag-abort listener behind the overlay cannot also act on it.
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      // `offsetParent === null` drops anything inside a collapsed section: focusing a control the
      // operator cannot see reads as the trap having lost the focus altogether.
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || active === dialog)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      restoreTo?.focus();
    };
  }, [open, panelRef, onClose]);
}
