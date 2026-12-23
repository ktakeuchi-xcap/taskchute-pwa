import { addDays } from 'date-fns';
import { isWorkingLocation, type CalendarClient, type CalendarEvent } from '@/lib/google/calendar';
import { rememberWorkingLocations } from './workingLocations';
import type { SheetsClient, ValueRange } from '@/lib/google/sheets';
import { TASKDB_HEADERS, TASKDB_SHEET, buildHeaderIndex } from '@/features/tasks/api/headers';
import { buildTaskRow, parseTaskDbRows } from '@/features/tasks/api/serializers';
import { listMeetingRules } from '@/features/tasks/api/meetingCategoryRules';
import { formatDateForSheet } from '@/lib/google/sheetDate';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';

// Asymmetric on purpose — see the identical constants/reasoning in
// syncCalendarToSheet.ts (ISS-30): a narrow forward window means meetings
// scheduled beyond it stay invisible until the user reopens the app and a
// fresh sync re-centers the window on "now".
const SYNC_WINDOW_DAYS_PAST = 15;
const SYNC_WINDOW_DAYS_FUTURE = 30;
const SOURCE_HEADER = 'Source';

// A legitimate "vanished from Calendar" batch (declined/cancelled meetings)
// is normally a handful of rows. A count this large almost certainly means
// the vanished-event detection itself is broken — see the same constant
// and reasoning in syncCalendarToSheet.ts (ISS-24: an unrelated bug there
// once made every meeting row look vanished). Refusing to execute an
// abnormally large delete trades a bit of staleness for never mass-deleting
// real data again, regardless of which bug might trigger it next.
const MAX_SAFE_VANISHED_DELETE = 15;

export interface SyncMeetingsDeps {
  sheets: SheetsClient;
  calendar: CalendarClient;
  spreadsheetId: string;
  meetingCalendarId: string;
  now?: () => Date;
  generateId?: () => string;
}

export interface SyncMeetingsResult {
  addedCount: number;
  updatedCount: number;
  deletedCount: number;
  /**
   * Raw count of events the Calendar API returned for the sync window,
   * before the self-declined filter — surfaced end-to-end (see useSync.ts,
   * AppShell.tsx) so a "nothing added/updated" result is distinguishable
   * from "the calendar fetch itself came back empty" without needing to
   * inspect logs.
   */
  eventsFetched: number;
  /**
   * >0 means the "vanished from Calendar" delete pass found more rows than
   * MAX_SAFE_VANISHED_DELETE and skipped the deletion entirely rather than
   * risk mass-deleting real data — see the constant's comment.
   */
  deletionsSkippedForSafety: number;
  /**
   * How many rows this run recognized as *existing* meeting rows (Source=
   * Meeting, parsed successfully) before deciding what's new — surfaced to
   * tell apart "these events really are new" from "existing rows aren't
   * being recognized as existing" (e.g. a parsing/matching problem would
   * show as this staying at/near 0 even after a prior run added many rows).
   */
  existingMeetingRowsFound: number;
}

function defaultGenerateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tid-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function columnLetter(col1Based: number): string {
  let n = col1Based;
  let out = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    out = String.fromCharCode(65 + m) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function isDeclinedBySelf(event: CalendarEvent): boolean {
  return event.selfResponseStatus === 'declined';
}

// All-day events get 0 estimate so they never skew the workload gauge or
// the 案件別月間工数 dashboard — they're shown for visibility only.
function estimateMinutesFor(event: CalendarEvent): number {
  if (event.isAllDay) return 0;
  return Math.max(0, Math.round((event.end.getTime() - event.start.getTime()) / 60_000));
}

/**
 * Two rows sharing the same calendarEventId shouldn't happen, but a rare
 * cross-device sync race (see syncLock.ts) could still produce one on an
 * unlucky timing coincidence. This is a self-healing safety net: whenever
 * found, keep the earliest row and mark the rest for deletion.
 */
function findDuplicateRowNumbers(
  meetingTasks: Array<{ task: { calendarEventId: string }; rowNumber: number }>,
): number[] {
  const rowsByEventId = new Map<string, number[]>();
  for (const t of meetingTasks) {
    if (!t.task.calendarEventId) continue;
    const rows = rowsByEventId.get(t.task.calendarEventId) ?? [];
    rows.push(t.rowNumber);
    rowsByEventId.set(t.task.calendarEventId, rows);
  }
  const toDelete: number[] = [];
  for (const rows of rowsByEventId.values()) {
    if (rows.length <= 1) continue;
    const sorted = [...rows].sort((a, b) => a - b);
    toDelete.push(...sorted.slice(1));
  }
  return toDelete;
}

/**
 * One-way (Calendar -> Sheet) sync for the user's personal meeting calendar.
 * Never patches or deletes anything on the Calendar side — meeting tasks are
 * read-only from the app (see meetingStatus.ts for how their status is
 * derived, and TaskRow.tsx for why they have no edit/delete/start/end UI).
 *
 * Requires a "Source" column in the TaskDB header row to tell meeting rows
 * apart from ordinary ones; if that column isn't there yet this is a no-op
 * (rather than re-appending every meeting on every sync) so the app degrades
 * gracefully until the column is added.
 */
export async function syncMeetingsToSheet(deps: SyncMeetingsDeps): Promise<SyncMeetingsResult> {
  const { sheets, calendar, spreadsheetId, meetingCalendarId } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const generateId = deps.generateId ?? defaultGenerateId;
  const windowStart = addDays(now, -SYNC_WINDOW_DAYS_PAST);
  const windowEnd = addDays(now, SYNC_WINDOW_DAYS_FUTURE);

  const [sheetValuesInitial, events] = await Promise.all([
    sheets.getValues(spreadsheetId, TASKDB_SHEET),
    calendar.list(meetingCalendarId, windowStart, windowEnd),
  ]);
  let sheetValues = sheetValuesInitial;
  if (sheetValues.length === 0) {
    return {
      addedCount: 0,
      updatedCount: 0,
      deletedCount: 0,
      eventsFetched: events.length,
      deletionsSkippedForSafety: 0,
      existingMeetingRowsFound: 0,
    };
  }
  let headerRow = sheetValues[0]!;
  const sourceCol = headerRow.findIndex((cell) => cell === SOURCE_HEADER);
  if (sourceCol === -1) {
    return {
      addedCount: 0,
      updatedCount: 0,
      deletedCount: 0,
      eventsFetched: events.length,
      deletionsSkippedForSafety: 0,
      existingMeetingRowsFound: 0,
    };
  }
  let meetingTasks = parseTaskDbRows(sheetValues).filter(
    (t) => t.task.source === TaskSource.Meeting,
  );

  let dedupedCount = 0;
  const duplicateRows = findDuplicateRowNumbers(meetingTasks);
  if (duplicateRows.length > 0) {
    const sheetsMeta = await sheets.getSheetMetadata(spreadsheetId);
    const taskDbSheet = sheetsMeta.find((s) => s.title === TASKDB_SHEET);
    if (taskDbSheet) {
      await sheets.deleteRows(
        spreadsheetId,
        taskDbSheet.sheetId,
        duplicateRows.map((rowNumber) => rowNumber - 1),
      );
      dedupedCount = duplicateRows.length;
      // Row numbers shifted after deleting — re-read before doing anything
      // else so the rest of this function isn't working from stale numbers.
      sheetValues = await sheets.getValues(spreadsheetId, TASKDB_SHEET);
      headerRow = sheetValues[0]!;
      meetingTasks = parseTaskDbRows(sheetValues).filter(
        (t) => t.task.source === TaskSource.Meeting,
      );
    }
  }

  const idx = buildHeaderIndex(headerRow, TASKDB_HEADERS);
  const { category: rules, workload: workloadRules } = await listMeetingRules(
    sheets,
    spreadsheetId,
  );
  const ruleBySeriesId = new Map(rules.map((r) => [r.recurringEventId, r]));
  const workloadRuleBySeriesId = new Map(workloadRules.map((r) => [r.recurringEventId, r]));

  const byEventId = new Map(meetingTasks.map((t) => [t.task.calendarEventId, t]));
  // 勤務場所 (working location) entries are not meetings: never added, and
  // rows added before they were told apart are removed (below).
  const workingLocations = events.filter(isWorkingLocation);
  rememberWorkingLocations(workingLocations);
  const workingLocationIds = new Set(workingLocations.map((e) => e.id));
  const qualifyingEvents = events.filter((e) => !isDeclinedBySelf(e) && !isWorkingLocation(e));
  const qualifyingEventIds = new Set(qualifyingEvents.map((e) => e.id));

  const cellRange = (col0Based: number, row: number) =>
    `${TASKDB_SHEET}!${columnLetter(col0Based + 1)}${row}`;

  const updates: ValueRange[] = [];
  const rowsToAppend: unknown[][] = [];
  let updatedCount = 0;

  for (const event of qualifyingEvents) {
    const existing = byEventId.get(event.id);
    const estimateMinutes = estimateMinutesFor(event);

    if (!existing) {
      const seriesId = event.recurringEventId ?? event.id;
      const rule = ruleBySeriesId.get(seriesId);
      const category =
        rule &&
        (!rule.effectiveFromDate || event.start.getTime() >= rule.effectiveFromDate.getTime())
          ? rule.category
          : null;
      const workloadRule = workloadRuleBySeriesId.get(seriesId);
      const countsTowardWorkload =
        workloadRule &&
        (!workloadRule.effectiveFromDate ||
          event.start.getTime() >= workloadRule.effectiveFromDate.getTime())
          ? workloadRule.countsTowardWorkload
          : true;
      const task: Task = {
        taskId: generateId(),
        taskName: event.summary,
        category,
        estimateMinutes,
        scheduledStartTime: event.start,
        scheduledEndTime: event.end,
        actualStartTime: null,
        actualEndTime: null,
        status: TaskStatus.NotStarted,
        calendarEventId: event.id,
        source: TaskSource.Meeting,
        recurringEventId: seriesId,
        countsTowardWorkload,
      };
      rowsToAppend.push(buildTaskRow(headerRow, task));
      continue;
    }

    const row = existing.rowNumber;
    const rowUpdates: ValueRange[] = [];
    if (existing.task.taskName !== event.summary) {
      rowUpdates.push({ range: cellRange(idx.TaskName, row), values: [[event.summary]] });
    }
    if (existing.task.scheduledStartTime.getTime() !== event.start.getTime()) {
      rowUpdates.push({
        range: cellRange(idx.ScheduledStartTime, row),
        values: [[formatDateForSheet(event.start)]],
      });
    }
    if (existing.task.scheduledEndTime.getTime() !== event.end.getTime()) {
      rowUpdates.push({
        range: cellRange(idx.ScheduledEndTime, row),
        values: [[formatDateForSheet(event.end)]],
      });
    }
    if (existing.task.estimateMinutes !== estimateMinutes) {
      rowUpdates.push({ range: cellRange(idx.EstimateMinutes, row), values: [[estimateMinutes]] });
    }
    if (rowUpdates.length > 0) {
      updates.push(...rowUpdates);
      updatedCount += 1;
    }
  }

  if (rowsToAppend.length > 0) {
    await sheets.appendRows(spreadsheetId, TASKDB_SHEET, rowsToAppend);
  }
  if (updates.length > 0) {
    await sheets.batchUpdateValues(spreadsheetId, updates);
  }

  // A meeting task whose event is gone from the qualifying set (deleted, or
  // now declined) and whose own scheduled time falls inside the query window
  // is removed from TaskDB — same false-positive guard as
  // syncCalendarToSheet: a task scheduled further out just won't appear in
  // `events` regardless of whether its Calendar event still exists.
  const vanishedRows = meetingTasks
    .filter(
      (t) =>
        t.task.calendarEventId &&
        !qualifyingEventIds.has(t.task.calendarEventId) &&
        !workingLocationIds.has(t.task.calendarEventId),
    )
    .filter((t) => {
      const occursAt = t.task.scheduledStartTime.getTime();
      return occursAt >= windowStart.getTime() && occursAt <= windowEnd.getTime();
    })
    .map((t) => t.rowNumber);
  // Rows of working-location entries: each matched to an event Google itself
  // reports as one, so not subject to the vanished-rows safety cap.
  const workingLocationRows = meetingTasks
    .filter((t) => workingLocationIds.has(t.task.calendarEventId))
    .map((t) => t.rowNumber);

  let deletedCount = 0;
  let deletionsSkippedForSafety = 0;
  const rowsToDelete = [...workingLocationRows];
  if (vanishedRows.length > MAX_SAFE_VANISHED_DELETE) {
    deletionsSkippedForSafety = vanishedRows.length;
  } else {
    rowsToDelete.push(...vanishedRows);
  }
  if (rowsToDelete.length > 0) {
    const sheetsMeta = await sheets.getSheetMetadata(spreadsheetId);
    const taskDbSheet = sheetsMeta.find((s) => s.title === TASKDB_SHEET);
    if (taskDbSheet) {
      await sheets.deleteRows(
        spreadsheetId,
        taskDbSheet.sheetId,
        rowsToDelete.map((rowNumber) => rowNumber - 1),
      );
      deletedCount = rowsToDelete.length;
    }
  }

  return {
    addedCount: rowsToAppend.length,
    updatedCount,
    deletedCount: deletedCount + dedupedCount,
    eventsFetched: events.length,
    deletionsSkippedForSafety,
    existingMeetingRowsFound: meetingTasks.length,
  };
}
