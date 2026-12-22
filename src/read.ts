import { decoderFor, SNIFF_BYTES } from "./charset.js";
import { FeedFetchError } from "./fetch-error.js";
import { checkMaxItems, itemEndTag, MAX_ITEMS } from "./parse.js";

export interface ReadOptions {
  /** Bytes to read, after decompression. Default 5 MiB. */
  maxBytes?: number;
  /** Items to read from an RSS or Atom feed. Default 200. */
  maxItems?: number;
}

export interface FeedText {
  text: string;
  /** Reading stopped at a limit, and `text` ends after the last complete item before it. */
  truncated: boolean;
}

/** Enough of the start to see the root element past an XML declaration, comments and a stylesheet line. */
const ROOT_CHARS = 4096;

/** Collects text and counts item end tags, without parsing. */
class ItemScanner {
  count = 0;
  #max: number;
  // Joined once at the end: searching one growing string would copy all of it for every chunk.
  #parts: string[] = [];
  #length = 0;
  #endTag: string | null | undefined; // undefined until the root element is known
  #tail = ""; // the last characters searched, in case the next chunk completes a tag
  #end = 0; // just past the last end tag counted

  constructor(max: number) {
    this.#max = max;
  }

  get text() {
    return this.#parts.join("");
  }

  get full() {
    return this.count >= this.#max;
  }

  /** The text up to the last complete item. */
  cut(): FeedText {
    return { text: this.text.slice(0, this.#end), truncated: true };
  }

  add(chunk: string, last: boolean) {
    this.#parts.push(chunk);
    this.#length += chunk.length;
    if (this.#endTag !== undefined) return this.#scan(chunk);
    if (this.#length < ROOT_CHARS && !last) return;
    const start = this.text;
    this.#endTag = itemEndTag(start.slice(0, ROOT_CHARS));
    this.#scan(start);
  }

  #scan(chunk: string) {
    const tag = this.#endTag;
    if (!tag) return;
    const text = this.#tail + chunk;
    const offset = this.#length - text.length;
    let from = 0;
    while (!this.full) {
      const start = text.indexOf(tag, from);
      if (start === -1) break;
      this.count++;
      from = start + tag.length;
      this.#end = offset + from;
    }
    this.#tail = text.slice(1 - tag.length);
  }
}

/** The chunks of a body. Leaving the loop early cancels the download. */
async function* chunksOf(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    await reader.cancel();
  }
}

/** Decodes a body whose charset is only known once its first bytes are in. */
class BodyDecoder {
  #decoder: TextDecoder | undefined;
  #head = new Uint8Array();
  #contentType: string | null;

  constructor(contentType: string | null) {
    this.#contentType = contentType;
  }

  decode(chunk: Uint8Array, last: boolean): string {
    if (this.#decoder) return this.#decoder.decode(chunk, { stream: !last });
    const head = new Uint8Array(this.#head.length + chunk.length);
    head.set(this.#head);
    head.set(chunk, this.#head.length);
    this.#head = head;
    if (head.length < SNIFF_BYTES && !last) return "";
    this.#decoder = decoderFor(head, this.#contentType);
    return this.#decoder.decode(head, { stream: !last });
  }
}

/**
 * Read a feed as it downloads and stop after `maxItems` items or `maxBytes` bytes, cancelling the rest.
 * Only RSS and Atom can stop part way: JSON Feed and web pages over `maxBytes` throw TOO_LARGE.
 */
export async function readFeed(
  response: Response,
  { maxBytes = 5 * 1024 * 1024, maxItems = MAX_ITEMS }: ReadOptions = {},
): Promise<FeedText> {
  checkMaxItems(maxItems);
  if (!(maxBytes > 0)) throw new RangeError("Invalid maxBytes");
  if (!response.body) return { text: "", truncated: false };
  const decoder = new BodyDecoder(response.headers.get("content-type"));
  const scanner = new ItemScanner(maxItems);
  let room = maxBytes;
  for await (const chunk of chunksOf(response.body)) {
    const tooLarge = chunk.length > room;
    const part = chunk.subarray(0, room);
    room -= part.length;
    scanner.add(decoder.decode(part, tooLarge), tooLarge);
    if (scanner.full) return scanner.cut();
    if (tooLarge) {
      if (!scanner.count) throw new FeedFetchError("TOO_LARGE");
      return scanner.cut();
    }
  }
  scanner.add(decoder.decode(new Uint8Array(), true), true);
  return scanner.full
    ? scanner.cut()
    : { text: scanner.text, truncated: false };
}
