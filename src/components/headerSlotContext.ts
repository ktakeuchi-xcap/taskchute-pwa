import { createContext } from 'react';

export interface HeaderSlotElements {
  title: HTMLElement | null;
  actions: HTMLElement | null;
  aside: HTMLElement | null;
  /** The 今日 tab's second row: its view switch and what's running now. */
  toolbar: HTMLElement | null;
}

/** AppShell's header slot elements, filled by the active tab via HeaderSlot.tsx. */
export const HeaderSlotContext = createContext<HeaderSlotElements>({
  title: null,
  actions: null,
  aside: null,
  toolbar: null,
});
