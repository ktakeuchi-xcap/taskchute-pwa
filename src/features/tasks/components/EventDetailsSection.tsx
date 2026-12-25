import { useMemo, useState, type ReactNode } from 'react';
import { AlignLeft, MapPin, Users, Video } from 'lucide-react';
import type { CalendarEventDetails, EventAttendee } from '@/lib/google/calendar';
import { parseDescription, type DescriptionPart } from '@/lib/google/eventDescription';

const ATTENDEES_SHOWN = 6;

const RESPONSE_LABEL: Record<string, string> = {
  accepted: '参加',
  declined: '不参加',
  tentative: '未定',
  needsAction: '未回答',
};

const linkClass =
  'text-[#d4d4d4] underline decoration-[#5a5a5a] underline-offset-2 hover:decoration-[#d4d4d4]';

/**
 * An event's 参加者 / ビデオ通話 / 場所 / 説明, as Google Calendar has them
 * (read-only). Renders nothing for an event with none of these.
 */
export function EventDetailsSection({ details }: { details: CalendarEventDetails }) {
  const description = useMemo(
    () => (details.description ? parseDescription(details.description) : []),
    [details.description],
  );
  const hasMeta = details.attendees.length > 0 || !!details.videoUrl || !!details.location;

  return (
    <>
      {hasMeta ? (
        <div className="border-t border-[#303030] py-1">
          {details.attendees.length > 0 ? <AttendeeRows attendees={details.attendees} /> : null}
          {details.videoUrl ? (
            <DetailRow icon={<Video className="h-3.5 w-3.5" />}>
              <a
                href={details.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                ビデオ通話に参加
              </a>
              <span className="ml-2 truncate text-[11px] text-[#7f7f7f]">
                {hostOf(details.videoUrl)}
              </span>
            </DetailRow>
          ) : null}
          {details.location ? (
            <DetailRow icon={<MapPin className="h-3.5 w-3.5" />}>
              <Location value={details.location} />
            </DetailRow>
          ) : null}
        </div>
      ) : null}

      {description.length > 0 ? (
        <div className="border-t border-[#303030] py-1">
          <DetailRow icon={<AlignLeft className="h-3.5 w-3.5" />} top>
            <p className="select-text whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              <DescriptionText parts={description} />
            </p>
          </DetailRow>
        </div>
      ) : null}
    </>
  );
}

function AttendeeRows({ attendees }: { attendees: EventAttendee[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? attendees : attendees.slice(0, ATTENDEES_SHOWN);
  const hidden = attendees.length - shown.length;
  return (
    <DetailRow icon={<Users className="h-3.5 w-3.5" />} top>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[#a3a3a3]">参加者 {attendees.length}人</span>
        <ul className="flex flex-col gap-0.5">
          {shown.map((a, i) => (
            <li key={`${a.name}-${i}`} className="flex min-w-0 items-center gap-1.5">
              <span
                className={
                  a.responseStatus === 'declined'
                    ? 'truncate text-[#7f7f7f] line-through'
                    : 'truncate'
                }
              >
                {a.name}
                {a.self ? '（自分）' : ''}
              </span>
              {a.organizer ? (
                <span className="flex-shrink-0 text-[10.5px] text-[#7f7f7f]">主催者</span>
              ) : null}
              {a.responseStatus &&
              a.responseStatus !== 'accepted' &&
              RESPONSE_LABEL[a.responseStatus] ? (
                <span className="flex-shrink-0 text-[10.5px] text-[#7f7f7f]">
                  {RESPONSE_LABEL[a.responseStatus]}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {hidden > 0 || expanded ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="self-start rounded text-[11px] text-[#9b9b9b] hover:text-[#d4d4d4]"
          >
            {expanded ? '折りたたむ' : `他${hidden}人を表示`}
          </button>
        ) : null}
      </div>
    </DetailRow>
  );
}

function Location({ value }: { value: string }) {
  // An address or place name opens in Google Maps; a location that is itself a link (a meeting URL) opens as is.
  if (/https?:\/\//i.test(value)) {
    return (
      <span className="select-text break-words [overflow-wrap:anywhere]">
        <DescriptionText parts={parseDescription(value)} />
      </span>
    );
  }
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`${linkClass} break-words [overflow-wrap:anywhere]`}
    >
      {value}
    </a>
  );
}

function DescriptionText({ parts }: { parts: DescriptionPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.href ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {p.text}
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function DetailRow({
  icon,
  children,
  top,
}: {
  icon: ReactNode;
  children: ReactNode;
  top?: boolean;
}) {
  return (
    <div
      className={`mx-1 flex min-h-[28px] gap-2.5 px-2 ${top ? 'items-start py-1.5' : 'items-center'}`}
    >
      <span
        className={`flex w-3.5 flex-shrink-0 justify-center text-[#7f7f7f] ${top ? 'pt-[2px]' : ''}`}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 items-center px-1.5 text-[12px] leading-[1.6] text-[#d4d4d4]">
        {children}
      </div>
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}
