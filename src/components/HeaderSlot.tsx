import { useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HeaderSlotContext, type HeaderSlotElements } from './headerSlotContext';

function HeaderPortal({ slot, children }: { slot: keyof HeaderSlotElements; children: ReactNode }) {
  const target = useContext(HeaderSlotContext)[slot];
  return target ? createPortal(children, target) : null;
}

/** Replaces the tab's default page title (e.g. the 今日 tab's "2026 12月"). */
export function HeaderTitle({ children }: { children: ReactNode }) {
  return <HeaderPortal slot="title">{children}</HeaderPortal>;
}

/** Buttons placed left of the sync button in the header's top row. */
export function HeaderActions({ children }: { children: ReactNode }) {
  return <HeaderPortal slot="actions">{children}</HeaderPortal>;
}

/** Small text placed right of the page title (e.g. 終了見込み). */
export function HeaderAside({ children }: { children: ReactNode }) {
  return <HeaderPortal slot="aside">{children}</HeaderPortal>;
}

/**
 * Placed in the header's top row, in the free space left of its buttons:
 * takes only what the buttons leave (they never shrink), adds no height.
 */
export function HeaderLead({ children }: { children: ReactNode }) {
  return <HeaderPortal slot="lead">{children}</HeaderPortal>;
}
