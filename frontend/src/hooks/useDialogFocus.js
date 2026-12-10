import { useEffect, useRef } from 'react';

/** Keep a slide-over modal in the keyboard flow and restore its opener on close. */
export default function useDialogFocus(panelRef, open, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open || !panelRef.current) return;
    const panel = panelRef.current;
    const previous = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    const inert = [];
    let branch = panel.parentElement;
    while (branch && branch !== document.body) {
      for (const sibling of branch.parentElement.children) {
        if (sibling !== branch && !['SCRIPT', 'STYLE'].includes(sibling.tagName)) {
          inert.push([sibling, sibling.inert]);
          sibling.inert = true;
        }
      }
      branch = branch.parentElement;
    }
    document.body.style.overflow = 'hidden';
    panel.focus();
    // A confirmation modal can open above a drawer. Only the top dialog owns keys.
    const isTop = () => [...document.querySelectorAll('[aria-modal="true"]')].at(-1) === panel;
    const focusables = () => [...panel.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')]
      .filter(el => !el.closest('[hidden], [inert]') && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
    const onKeyDown = event => {
      if (!isTop()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current?.();
      } else if (event.key === 'Tab') {
        const items = focusables();
        const first = items[0];
        const last = items.at(-1);
        if (!first) { event.preventDefault(); panel.focus(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    const onFocus = event => { if (isTop() && !panel.contains(event.target)) panel.focus(); };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocus);
      inert.forEach(([el, value]) => { el.inert = value; });
      document.body.style.overflow = oldOverflow;
      if (previous?.isConnected) previous.focus?.();
    };
  }, [open, panelRef]);
}
