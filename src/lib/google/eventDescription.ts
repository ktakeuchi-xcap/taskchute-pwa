/** A run of an event description's text, optionally a link. */
export interface DescriptionPart {
  text: string;
  href?: string;
}

const URL_RE = /https?:\/\/[^\s<>"']+/g;
const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'LI',
  'UL',
  'OL',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TR',
]);

function safeHref(href: string | null): string | undefined {
  return href && /^https?:\/\//i.test(href.trim()) ? href.trim() : undefined;
}

/** Splits plain text into text and the http(s) addresses in it. */
function linkify(text: string): DescriptionPart[] {
  const out: DescriptionPart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    // A trailing ）。, or ) belongs to the sentence, not the address.
    const url = m[0].replace(/[).,、。）]+$/, '');
    const at = m.index;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: url, href: url });
    last = at + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

function looksLikeHtml(value: string): boolean {
  return /<(br|p|div|a|b|i|u|span|ul|ol|li|strong|em)\b[^>]*>/i.test(value);
}

/**
 * An event description as text and links, for showing as text (never as
 * HTML): Google keeps it as plain text, or as HTML when written in Google
 * Calendar on the web. Only http(s) links are kept as links.
 */
export function parseDescription(value: string): DescriptionPart[] {
  if (!looksLikeHtml(value)) return linkify(value.trim());
  const doc = new DOMParser().parseFromString(value, 'text/html');
  const parts: DescriptionPart[] = [];
  const push = (text: string) => {
    if (text) parts.push(...linkify(text));
  };
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        push(child.textContent ?? '');
      } else if (child instanceof Element) {
        const tag = child.tagName;
        if (tag === 'BR') {
          push('\n');
        } else if (tag === 'A') {
          const href = safeHref(child.getAttribute('href'));
          const text = child.textContent ?? '';
          if (href) parts.push({ text: text.trim() || href, href });
          else push(text);
        } else if (tag === 'SCRIPT' || tag === 'STYLE') {
          continue;
        } else {
          if (tag === 'LI') push('・');
          walk(child);
          if (BLOCK_TAGS.has(tag)) push('\n');
        }
      }
    }
  };
  walk(doc.body);
  return trimParts(mergeText(parts));
}

function mergeText(parts: DescriptionPart[]): DescriptionPart[] {
  const out: DescriptionPart[] = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (prev && !prev.href && !p.href) prev.text += p.text;
    else out.push({ ...p });
  }
  return out;
}

/** No blank lines at either end, and at most one blank line in a row. */
function trimParts(parts: DescriptionPart[]): DescriptionPart[] {
  const out = parts.map((p) => (p.href ? p : { text: p.text.replace(/\n{3,}/g, '\n\n') }));
  if (out[0] && !out[0].href) out[0] = { text: out[0].text.replace(/^\s+/, '') };
  const lastIdx = out.length - 1;
  if (out[lastIdx] && !out[lastIdx].href)
    out[lastIdx] = { text: out[lastIdx].text.replace(/\s+$/, '') };
  return out.filter((p) => p.text !== '');
}
