import { create } from 'zustand';

export type Tab = 'today' | 'upcoming' | 'waiting' | 'dashboard' | 'settings';

/** How the 今日 tab lays out the day: calendar-style time grid, or a plain list. */
export type TodayView = 'timeline' | 'list';

interface UIState {
  currentTab: Tab;
  setTab: (tab: Tab) => void;
  /** The ＋ button's add sheet (task / 確認待ち / routine generation). */
  addSheetOpen: boolean;
  setAddSheetOpen: (open: boolean) => void;
  todayView: TodayView;
  setTodayView: (view: TodayView) => void;
}

export const useUIStore = create<UIState>((set) => ({
  currentTab: 'today',
  setTab: (tab) => set({ currentTab: tab }),
  addSheetOpen: false,
  setAddSheetOpen: (open) => set({ addSheetOpen: open }),
  todayView: 'timeline',
  setTodayView: (view) => set({ todayView: view }),
}));
