import { create } from 'zustand';

/** The two calendars the app itself manages; other keys are Google calendar ids. */
export const TASKCHUTE_CALENDAR_KEY = 'taskchute';
export const MEETING_CALENDAR_KEY = 'meeting';

const STORAGE_KEY = 'taskchute.calendarVisibility';

function read(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, v]) => typeof v === 'boolean'),
    ) as Record<string, boolean>;
  } catch {
    return {};
  }
}

interface CalendarVisibilityState {
  /** Explicit choices only; a calendar without one uses its default (see isCalendarVisible). */
  visibility: Record<string, boolean>;
  setVisible: (key: string, visible: boolean) => void;
}

/**
 * Which calendars the day views show. Display only — hiding a calendar
 * changes nothing in TaskDB, Google Calendar or the workload figures.
 * Kept per browser.
 */
export const useCalendarVisibility = create<CalendarVisibilityState>((set, get) => ({
  visibility: read(),
  setVisible: (key, visible) => {
    const next = { ...get().visibility, [key]: visible };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable — keep it for this session only
    }
    set({ visibility: next });
  },
}));

/** The app's own two calendars default to shown; others follow Google Calendar's checkbox. */
export function isCalendarVisible(
  visibility: Record<string, boolean>,
  key: string,
  defaultVisible: boolean,
): boolean {
  return visibility[key] ?? defaultVisible;
}
