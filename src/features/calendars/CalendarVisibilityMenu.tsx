import { useEffect, useRef, useState } from 'react';
import { Check, Layers } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { EVENT_TONES } from '@/features/tasks/eventTone';
import { env } from '@/lib/env';
import {
  isCalendarVisible,
  MEETING_CALENDAR_KEY,
  TASKCHUTE_CALENDAR_KEY,
  useCalendarVisibility,
} from './calendarVisibilityStore';
import { CALENDAR_LIST_QUERY_KEY, useOtherCalendars } from './useCalendars';

/**
 * The header's calendar switcher: every calendar of the signed-in account,
 * each with a checkbox in its own color, as a calendar app's sidebar lists
 * them. Display only — see calendarVisibilityStore.
 */
export function CalendarVisibilityMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { client } = useAuth();
  const qc = useQueryClient();
  const visibility = useCalendarVisibility((s) => s.visibility);
  const setVisible = useCalendarVisibility((s) => s.setVisible);
  const { calendars, isLoading, error, needsConsent } = useOtherCalendars();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const reconsent = async () => {
    if (!client) return;
    try {
      await client.signIn();
      await qc.invalidateQueries({ queryKey: CALENDAR_LIST_QUERY_KEY });
    } catch {
      // the sign-in popup was closed — leave the prompt as it is
    }
  };

  const own = [
    { key: TASKCHUTE_CALENDAR_KEY, name: 'TaskChute', color: EVENT_TONES.notStarted.bar },
    ...(env.meetingCalendarId
      ? [{ key: MEETING_CALENDAR_KEY, name: '会議カレンダー', color: EVENT_TONES.meeting.bar }]
      : []),
  ];

  return (
    <div ref={ref} className="relative flex h-11 items-center px-1">
      <button
        type="button"
        aria-label="表示するカレンダー"
        title="表示するカレンダー"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-[27px] w-[27px] items-center justify-center rounded-md border border-[#303030] bg-[#262626] text-[#a3a3a3] hover:text-[#d4d4d4]"
      >
        <Layers className="h-3.5 w-3.5" />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="表示するカレンダー"
          className="absolute right-1 top-[40px] z-50 max-h-[70vh] w-[248px] overflow-y-auto rounded-lg border border-[#303030] bg-[#252525] py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.6)]"
        >
          <GroupLabel>TaskChute</GroupLabel>
          {own.map((c) => (
            <CalendarRow
              key={c.key}
              name={c.name}
              color={c.color}
              checked={isCalendarVisible(visibility, c.key, true)}
              onChange={(v) => setVisible(c.key, v)}
            />
          ))}

          <div className="mx-3 my-1.5 border-t border-[#303030]" />
          <GroupLabel>Google カレンダー</GroupLabel>
          {needsConsent ? (
            <div className="px-3 py-1 text-[11px] leading-relaxed text-[#a3a3a3]">
              カレンダーの一覧を読むには、もう一度ログインして許可してください
              <button
                type="button"
                onClick={reconsent}
                className="mt-1.5 block h-6 rounded-md bg-[#e6e6e6] px-2.5 text-[11px] font-semibold text-[#191919] hover:bg-white"
              >
                ログインして許可
              </button>
            </div>
          ) : isLoading ? (
            <p className="px-3 py-1 text-[11px] text-[#7f7f7f]">読み込み中…</p>
          ) : error ? (
            <p className="px-3 py-1 text-[11px] text-[#df6057]">
              カレンダーの一覧を読み込めませんでした
            </p>
          ) : calendars.length === 0 ? (
            <p className="px-3 py-1 text-[11px] text-[#7f7f7f]">ほかのカレンダーはありません</p>
          ) : (
            calendars.map((c) => (
              <CalendarRow
                key={c.id}
                name={c.name}
                color={c.color}
                checked={isCalendarVisible(visibility, c.id, c.selected)}
                onChange={(v) => setVisible(c.id, v)}
              />
            ))
          )}
          <p className="px-3 pb-0.5 pt-1.5 text-[10px] leading-relaxed text-[#6f6f6f]">
            表示の切り替えのみです。工数とカレンダーの中身は変わりません
          </p>
        </div>
      ) : null}
    </div>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <div className="px-3 pb-0.5 pt-1 text-[10.5px] font-medium text-[#7f7f7f]">{children}</div>
  );
}

function CalendarRow({
  name,
  color,
  checked,
  onChange,
}: {
  name: string;
  color: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="mx-1 flex h-7 w-[calc(100%-8px)] items-center gap-2 rounded-md px-2 text-left hover:bg-[#2f2f2f]"
    >
      <span
        aria-hidden
        className="flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-[3px] border"
        style={{ borderColor: color, background: checked ? color : 'transparent' }}
      >
        {checked ? <Check className="h-2.5 w-2.5 text-[#191919]" strokeWidth={3} /> : null}
      </span>
      <span className="truncate text-[12px] text-[#d4d4d4]">{name}</span>
    </button>
  );
}
