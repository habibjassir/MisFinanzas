import { useEffect } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    return el.tabIndex >= 0;
  });
}

/**
 * Traps keyboard Tab focus inside an open dialog container and restores focus
 * to the previously active trigger element when the dialog closes.
 */
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previousFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = containerRef.current;

    if (container !== null) {
      const focusables = getFocusableElements(container);
      const target = focusables[0] ?? container;
      if (!container.contains(document.activeElement)) {
        target.focus();
      }
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return;
      const activeContainer = containerRef.current;
      if (activeContainer === null) return;

      const focusables = getFocusableElements(activeContainer);
      if (focusables.length === 0) {
        event.preventDefault();
        activeContainer.focus();
        return;
      }

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (event.shiftKey) {
        if (current === null || !activeContainer.contains(current) || current === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === null || !activeContainer.contains(current) || current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocused !== null && previousFocused.isConnected) {
        previousFocused.focus();
      }
    };
  }, [containerRef, open]);
}
