import { create } from 'zustand';

export type Tab = 'today' | 'upcoming' | 'waiting' | 'dashboard' | 'settings';

/** How the 今日 tab lays out the day: calendar-style time grid, or a plain list. */
export type TodayView = 'timeline' | 'list';

const TODAY_DAYS_STORAGE_KEY = 'taskchute.todayDays';
export const MAX_TODAY_DAYS = 9;

function readTodayDays(): number {
  try {
    const n = Number(localStorage.getItem(TODAY_DAYS_STORAGE_KEY));
    return Number.isInteger(n) && n >= 1 && n <= MAX_TODAY_DAYS ? n : 1;
  } catch {
    return 1;
  }
}

/** A slot picked on the time grid for a new task (plus the name typed so far). */
export interface AddPrefill {
  startTime: Date;
  estimateMinutes: number;
  taskName?: string;
}

interface UIState {
  currentTab: Tab;
  setTab: (tab: Tab) => void;
  /** The ＋ button's add sheet (task / 確認待ち / routine generation). */
  addSheetOpen: boolean;
  setAddSheetOpen: (open: boolean) => void;
  /** Start time / estimate picked on the time grid for the next new task (null = form defaults). */
  addPrefill: AddPrefill | null;
  /** Bumped each time a new slot is picked (a fresh form), not when the open one is edited. */
  addPrefillSeq: number;
  openAddSheetWith: (prefill: AddPrefill) => void;
  /** Updates the open slot as its form is edited, so the grid's placeholder follows. */
  setAddPrefill: (prefill: AddPrefill) => void;
  todayView: TodayView;
  setTodayView: (view: TodayView) => void;
  /** How many day columns the 今日 tab's time grid shows (number keys 1–9). Kept per browser. */
  todayDays: number;
  setTodayDays: (days: number) => void;
}

export const useUIStore = create<UIState>((set) => ({
  currentTab: 'today',
  setTab: (tab) => set({ currentTab: tab }),
  addSheetOpen: false,
  setAddSheetOpen: (open) =>
    set(open ? { addSheetOpen: true } : { addSheetOpen: false, addPrefill: null }),
  addPrefill: null,
  addPrefillSeq: 0,
  openAddSheetWith: (prefill) =>
    set((s) => ({ addSheetOpen: true, addPrefill: prefill, addPrefillSeq: s.addPrefillSeq + 1 })),
  setAddPrefill: (prefill) => set({ addPrefill: prefill }),
  todayView: 'timeline',
  setTodayView: (view) => set({ todayView: view }),
  todayDays: readTodayDays(),
  setTodayDays: (days) => {
    const n = Math.min(MAX_TODAY_DAYS, Math.max(1, Math.round(days)));
    try {
      localStorage.setItem(TODAY_DAYS_STORAGE_KEY, String(n));
    } catch {
      // storage unavailable (private mode) — keep it for this session only
    }
    set({ todayDays: n });
  },
}));
