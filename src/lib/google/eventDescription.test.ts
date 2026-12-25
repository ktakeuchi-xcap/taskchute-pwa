// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDescription } from './eventDescription';

describe('parseDescription', () => {
  it('keeps plain text and turns its addresses into links', () => {
    expect(
      parseDescription('銀座 → 自宅\n経路: https://www.google.com/maps/dir/?api=1&x=1'),
    ).toEqual([
      { text: '銀座 → 自宅\n経路: ' },
      {
        text: 'https://www.google.com/maps/dir/?api=1&x=1',
        href: 'https://www.google.com/maps/dir/?api=1&x=1',
      },
    ]);
  });

  it('leaves sentence punctuation after an address out of the link', () => {
    expect(parseDescription('資料（https://example.com/a）。')).toEqual([
      { text: '資料（' },
      { text: 'https://example.com/a', href: 'https://example.com/a' },
      { text: '）。' },
    ]);
  });

  it('reads HTML as text with line breaks, never as markup', () => {
    const parts = parseDescription(
      '<b>議題</b><br>・進捗<br><a href="https://example.com/doc">資料</a><script>alert(1)</script><img src=x onerror=alert(1)>',
    );
    expect(parts).toEqual([
      { text: '議題\n・進捗\n' },
      { text: '資料', href: 'https://example.com/doc' },
    ]);
  });

  it('drops a link that is not http(s)', () => {
    expect(parseDescription('<a href="javascript:alert(1)">click</a>')).toEqual([
      { text: 'click' },
    ]);
  });

  it('collapses runs of blank lines and trims the ends', () => {
    expect(parseDescription('<p>a</p><br><br><br><p>b</p><br>')).toEqual([{ text: 'a\n\nb' }]);
  });
});
