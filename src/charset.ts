/** Bytes that always contain a charset declaration, when a document has one. */
export const SNIFF_BYTES = 1024;

/** The charset shown by a byte order mark, or by "<" written in UTF-16. */
function encodedCharset([a, b, c]: Uint8Array): string | undefined {
  if (a === 0xef && b === 0xbb && c === 0xbf) return "utf-8";
  if ((a === 0xff && b === 0xfe) || (a === 0x3c && b === 0)) return "utf-16le";
  if ((a === 0xfe && b === 0xff) || (a === 0 && b === 0x3c)) return "utf-16be";
  return undefined;
}

/** The charset in the XML declaration or HTML meta tag. */
function declaredCharset(head: Uint8Array): string | undefined {
  const text = new TextDecoder().decode(head.subarray(0, SNIFF_BYTES));
  const label =
    text.match(/<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i)?.[1] ??
    text.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  // A UTF-16 label that can be read as ASCII is wrong, so treat it as UTF-8 like browsers do.
  return label && /^utf-?16/i.test(label) ? "utf-8" : label;
}

/**
 * A decoder for a document that starts with `head`. The bytes themselves win over the Content-Type
 * charset, which wins over the declaration in the document. Unknown labels fall back to UTF-8.
 */
export function decoderFor(
  head: Uint8Array,
  contentType: string | null,
): TextDecoder {
  const label =
    encodedCharset(head) ??
    contentType?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
    declaredCharset(head);
  try {
    return new TextDecoder(label);
  } catch {
    return new TextDecoder();
  }
}
