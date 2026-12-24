import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient } from '@/lib/google/client';

vi.mock('@/lib/env', () => ({
  env: { notionRelayUrl: 'https://relay.example/exec' },
}));

const {
  listTasklist,
  patchTasklistItem,
  toCalendarEvent,
  trashTasklistItem,
  notionTasklistCalendar,
  NotionRelayError,
} = await import('./tasklist');

function auth(): AuthClient & { ensureToken: ReturnType<typeof vi.fn> } {
  return {
    ensureToken: vi.fn(async (o?: { forceRefresh?: boolean }) => (o?.forceRefresh ? 'new' : 'old')),
  } as unknown as AuthClient & { ensureToken: ReturnType<typeof vi.fn> };
}

function reply(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe('toCalendarEvent', () => {
  it('maps a timed range', () => {
    const ev = toCalendarEvent({
      id: 'p1',
      title: '資料作成',
      start: '2026-12-24T10:00:00.000+09:00',
      end: '2026-12-24T11:30:00.000+09:00',
      isDatetime: true,
      status: '未着手',
    })!;
    expect(ev.isAllDay).toBe(false);
    expect(ev.start.toISOString()).toBe('2026-12-24T01:00:00.000Z');
    expect(ev.end.toISOString()).toBe('2026-12-24T02:30:00.000Z');
    expect(ev.notion).toEqual({ status: '未着手', someday: false, url: null });
  });

  it('gives a timed item without an end 30 minutes', () => {
    const ev = toCalendarEvent({
      id: 'p1',
      title: 'x',
      start: '2026-12-24T10:00:00.000+09:00',
      end: null,
      isDatetime: true,
      status: null,
    })!;
    expect(ev.end.getTime() - ev.start.getTime()).toBe(30 * 60_000);
  });

  it('maps a date-only range to an all-day event with an exclusive end (JST)', () => {
    const ev = toCalendarEvent({
      id: 'p1',
      title: 'x',
      start: '2026-12-24',
      end: '2026-12-25',
      isDatetime: false,
      status: '完了',
    })!;
    expect(ev.isAllDay).toBe(true);
    expect(ev.start.toISOString()).toBe('2026-12-23T15:00:00.000Z');
    expect(ev.end.toISOString()).toBe('2026-12-25T15:00:00.000Z');
    expect(ev.notion?.status).toBe('完了');
  });

  it('keeps status, いつかやる and the link (中止 is hidden later, on the timeline)', () => {
    const ev = toCalendarEvent({
      id: 'p1',
      title: 'x',
      start: '2026-12-24',
      end: null,
      isDatetime: false,
      status: '中止',
      someday: true,
      url: 'https://www.notion.so/p1',
    });
    expect(ev?.notion).toEqual({ status: '中止', someday: true, url: 'https://www.notion.so/p1' });
  });
});

describe('relay calls', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists with a text/plain POST carrying the token in the body, JST bounds', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        ok: true,
        result: [
          {
            id: 'b',
            title: 'B',
            start: '2026-12-24T12:00:00+09:00',
            end: null,
            isDatetime: true,
            status: null,
          },
          { id: 'a', title: 'A', start: '2026-12-24', end: null, isDatetime: false, status: null },
        ],
      }),
    );
    const evs = await listTasklist(
      auth(),
      new Date('2026-12-20T15:00:00Z'),
      new Date('2027-01-03T15:00:00Z'),
    );
    expect(evs.map((e) => e.id)).toEqual(['a', 'b']);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://relay.example/exec');
    expect(init.headers['Content-Type']).toMatch(/^text\/plain/);
    expect(JSON.parse(init.body)).toEqual({
      op: 'list',
      from: '2026-12-21T00:00:00+09:00',
      to: '2027-01-04T00:00:00+09:00',
      token: 'old',
    });
  });

  it('renews the token once when the relay rejects it', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ ok: false, code: 'unauthenticated', error: 'invalid token' }))
      .mockResolvedValueOnce(reply({ ok: true, result: [] }));
    const a = auth();
    await listTasklist(a, new Date(), new Date());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body).token).toBe('new');
  });

  it('throws the relay error otherwise', async () => {
    fetchMock.mockResolvedValue(
      reply({ ok: false, code: 'forbidden', error: 'account not allowed' }),
    );
    await expect(listTasklist(auth(), new Date(), new Date())).rejects.toBeInstanceOf(
      NotionRelayError,
    );
  });

  it('sends a time change as a JST range', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        ok: true,
        result: {
          id: 'p1',
          title: 'x',
          start: '2026-12-24T13:00:00+09:00',
          end: '2026-12-24T14:00:00+09:00',
          isDatetime: true,
          status: null,
        },
      }),
    );
    const ev = await patchTasklistItem(auth(), 'p1', {
      start: new Date('2026-12-24T04:00:00Z'),
      end: new Date('2026-12-24T05:00:00Z'),
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      op: 'update',
      id: 'p1',
      start: '2026-12-24T13:00:00+09:00',
      end: '2026-12-24T14:00:00+09:00',
    });
    expect(ev.start.toISOString()).toBe('2026-12-24T04:00:00.000Z');
  });

  it('sends a title change alone', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        ok: true,
        result: {
          id: 'p1',
          title: '新',
          start: '2026-12-24',
          end: null,
          isDatetime: false,
          status: null,
        },
      }),
    );
    await patchTasklistItem(auth(), 'p1', { summary: '新' });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body).toMatchObject({ op: 'update', id: 'p1', title: '新' });
    expect(body.start).toBeUndefined();
  });

  it('sends status and いつかやる changes', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        ok: true,
        result: {
          id: 'p1',
          title: 'x',
          start: '2026-12-24',
          end: null,
          isDatetime: false,
          status: '完了',
          someday: true,
        },
      }),
    );
    const ev = await patchTasklistItem(auth(), 'p1', { status: '完了', someday: true });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      op: 'update',
      id: 'p1',
      status: '完了',
      someday: true,
    });
    expect(ev.notion).toMatchObject({ status: '完了', someday: true });
  });

  it('treats trashing an item already gone as done', async () => {
    fetchMock.mockResolvedValueOnce(reply({ ok: false, code: 'not_found', error: 'gone' }));
    await expect(trashTasklistItem(auth(), 'p1')).resolves.toBeUndefined();
  });
});

describe('notionTasklistCalendar', () => {
  it('is a writable calendar shown by default when the relay is set', () => {
    expect(notionTasklistCalendar()).toMatchObject({
      id: 'notion:tasklist',
      writable: true,
      selected: true,
    });
  });
});
