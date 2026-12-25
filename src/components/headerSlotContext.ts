import { createContext } from 'react';

export interface HeaderSlotElements {
  title: HTMLElement | null;
  actions: HTMLElement | null;
  aside: HTMLElement | null;
  /** The free space left of the header's top-row buttons. */
  lead: HTMLElement | null;
}

/** AppShell's header slot elements, filled by the active tab via HeaderSlot.tsx. */
export const HeaderSlotContext = createContext<HeaderSlotElements>({
  title: null,
  actions: null,
  aside: null,
  lead: null,
});
