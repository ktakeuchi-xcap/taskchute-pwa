import { describe, expect, it } from 'vitest';
import { toEventDetails } from './calendar';

describe('toEventDetails', () => {
  it('maps description, location, video link and attendees', () => {
    expect(
      toEventDetails({
        description: ' メモ ',
        location: '会議室A',
        conferenceData: {
          entryPoints: [
            { entryPointType: 'phone', uri: 'tel:+1' },
            { entryPointType: 'video', uri: 'https://zoom.example/j/1' },
          ],
        },
        attendees: [
          {
            email: 'a@example.com',
            displayName: 'Aさん',
            organizer: true,
            responseStatus: 'accepted',
          },
          { email: 'b@example.com', responseStatus: 'declined', self: true },
          { email: 'room@resource.example', displayName: '会議室A', resource: true },
        ],
        htmlLink: 'https://www.google.com/calendar/event?eid=x',
      }),
    ).toEqual({
      description: 'メモ',
      location: '会議室A',
      videoUrl: 'https://zoom.example/j/1',
      attendees: [
        { name: 'Aさん', responseStatus: 'accepted', organizer: true, self: false },
        { name: 'b@example.com', responseStatus: 'declined', organizer: false, self: true },
      ],
      htmlLink: 'https://www.google.com/calendar/event?eid=x',
    });
  });

  it('prefers the Meet link, and gives nulls for an event with no details', () => {
    expect(toEventDetails({ hangoutLink: 'https://meet.google.com/abc' }).videoUrl).toBe(
      'https://meet.google.com/abc',
    );
    expect(toEventDetails({ description: '  ', hangoutLink: 'javascript:x' })).toEqual({
      description: null,
      location: null,
      videoUrl: null,
      attendees: [],
      htmlLink: null,
    });
  });
});
