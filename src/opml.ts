import { Parser } from "htmlparser2";
import { decodeHTML, decodeHTMLAttribute, escapeUTF8 } from "entities";

type Fields = Record<string, string>;
export interface Outline {
  attributes: Fields;
  children: Outline[];
}
export interface OpmlDocument {
  version: string;
  attributes: Fields;
  head: Fields;
  outlines: Outline[];
}
export interface OpmlOptions {
  maxBytes?: number;
  maxDepth?: number;
  maxEntries?: number;
  deduplicate?: boolean;
}

function decode(source: string | Uint8Array, max: number) {
  if (typeof source === "string") {
    if (source.length > max || new TextEncoder().encode(source).length > max)
      throw new RangeError("OPML byte limit exceeded");
    return source;
  }
  if (source.byteLength > max) throw new RangeError("OPML byte limit exceeded");
  const prefix = new TextDecoder().decode(source.subarray(0, 256));
  const label =
    source[0] === 255
      ? "utf-16le"
      : source[0] === 254
        ? "utf-16be"
        : prefix.match(/^\s*<\?xml[^>]*encoding=["']([^"']+)/i)?.[1];
  try {
    return new TextDecoder(label).decode(source);
  } catch {
    return new TextDecoder().decode(source);
  }
}

function parseLimits(options: OpmlOptions) {
  const {
    maxBytes = 8 * 1024 * 1024,
    maxDepth = 128,
    maxEntries = 50000,
  } = options;
  for (const limit of [maxBytes, maxDepth, maxEntries]) {
    if (!Number.isSafeInteger(limit) || limit < 0)
      throw new RangeError("Invalid OPML limit");
  }
  return { maxBytes, maxDepth, maxEntries };
}

function outlineTree(roots: Outline[], maxEntries: number) {
  const stack = [roots];
  let count = 0;
  // Only direct children of the body or a recognized outline belong to the tree.
  function isOutline(tags: string[]) {
    return tags[1] === "body" && tags.at(-1) === "outline";
  }
  return {
    open(tags: string[], attributes: Fields) {
      if (!isOutline(tags) || tags.length !== stack.length + 2) return;
      if (++count > maxEntries)
        throw new RangeError("OPML entry limit exceeded");
      const children: Outline[] = [];
      stack.at(-1)!.push({ attributes, children });
      stack.push(children);
    },
    close(tags: string[]) {
      if (isOutline(tags) && tags.length === stack.length + 1) stack.pop();
    },
  };
}

export function parseOpmlDocument(
  source: string | Uint8Array,
  options: OpmlOptions = {},
): OpmlDocument {
  const { maxBytes, maxDepth, maxEntries } = parseLimits(options);
  const doc: OpmlDocument = {
    version: "2.0",
    attributes: {},
    head: Object.create(null),
    outlines: [],
  };
  const tags: string[] = [];
  const tree = outlineTree(doc.outlines, maxEntries);
  let body = false;
  let literal = false;
  const parser = new Parser(
    {
      onopentag(name, raw) {
        tags.push(name);
        if (tags.length > maxDepth + 2)
          throw new RangeError("OPML depth limit exceeded");
        if (tags[0] !== "opml") throw new Error("Not an OPML file");
        const attrs = Object.fromEntries(
          Object.entries(raw).map(([k, v]) => [k, decodeHTMLAttribute(v)]),
        );
        if (tags.length === 1) {
          const { version = "2.0", ...rest } = attrs;
          doc.version = version;
          doc.attributes = rest;
        } else if (tags.length === 2 && name === "body") body = true;
        else if (tags[1] === "head" && tags.length === 3) doc.head[name] = "";
        else tree.open(tags, attrs);
      },
      onclosetag() {
        tree.close(tags);
        tags.pop();
      },
      oncdatastart() {
        literal = true;
      },
      oncdataend() {
        literal = false;
      },
      ontext(value) {
        if (tags[1] === "head" && tags.length === 3)
          doc.head[tags[2]] += literal ? value : decodeHTML(value);
      },
    },
    { xmlMode: true, decodeEntities: false },
  );
  parser.end(decode(source, maxBytes));
  if (!body) throw new Error("Not an OPML file");
  return doc;
}

export interface OpmlEntry {
  xmlUrl: string;
  title: string | null;
  htmlUrl: string | null;
  folder: string | null;
}

export function flattenOpml(
  doc: OpmlDocument,
  { deduplicate = false }: Pick<OpmlOptions, "deduplicate"> = {},
): OpmlEntry[] {
  const out: OpmlEntry[] = [];
  const seen = new Set<string>();
  const pending = doc.outlines
    .map((node) => ({ node, folder: null as string | null }))
    .reverse();
  while (pending.length) {
    const { node, folder } = pending.pop()!;
    const a = node.attributes;
    const title = (a.title ?? a.text)?.trim() || null;
    const xmlUrl = a.xmlUrl?.trim();
    if (xmlUrl && !seen.has(xmlUrl)) {
      out.push({ xmlUrl, title, htmlUrl: a.htmlUrl || null, folder });
      if (deduplicate) seen.add(xmlUrl);
    }
    for (let i = node.children.length - 1; i >= 0; i--) {
      pending.push({
        node: node.children[i],
        folder: folder ?? (xmlUrl ? null : title),
      });
    }
  }
  return out;
}

export function parseOpml(source: string | Uint8Array, options?: OpmlOptions) {
  return flattenOpml(parseOpmlDocument(source, options), options);
}

function key(name: string) {
  if (!/^[\p{L}_:][\p{L}\p{M}\p{N}_.:-]*$/u.test(name))
    throw new Error("Invalid XML name");
  return name;
}
const attributes = (fields: Fields) =>
  Object.entries(fields)
    .map(([k, v]) => " " + key(k) + '="' + escapeUTF8(v) + '"')
    .join("");

export function stringifyOpml(doc: OpmlDocument): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<opml" + attributes({ ...doc.attributes, version: "2.0" }) + ">",
    "  <head>",
  ];
  for (const [k, v] of Object.entries(doc.head))
    lines.push("    <" + key(k) + ">" + escapeUTF8(v) + "</" + k + ">");
  lines.push("  </head>", "  <body>");
  const pending: (Outline | null)[] = [...doc.outlines].reverse();
  while (pending.length) {
    const node = pending.pop();
    if (!node) lines.push("</outline>");
    else {
      lines.push(
        "<outline" +
          attributes(node.attributes) +
          (node.children.length ? ">" : "/>"),
      );
      if (node.children.length) {
        pending.push(null);
        for (let i = node.children.length - 1; i >= 0; i--)
          pending.push(node.children[i]);
      }
    }
  }
  return [...lines, "  </body>", "</opml>", ""].join("\n");
}

export interface OpmlFolder {
  name: string | null;
  feeds: { title: string; xmlUrl: string; htmlUrl: string | null }[];
}

export function buildOpml(title: string, folders: OpmlFolder[]) {
  const outlines: Outline[] = [];
  for (const { name, feeds } of folders) {
    const children: Outline[] = feeds.map((f) => ({
      attributes: {
        type: "rss",
        text: f.title,
        title: f.title,
        xmlUrl: f.xmlUrl,
        ...(f.htmlUrl && { htmlUrl: f.htmlUrl }),
      },
      children: [],
    }));
    if (name == null) outlines.push(...children);
    else outlines.push({ attributes: { title: name, text: name }, children });
  }
  return stringifyOpml({
    version: "2.0",
    attributes: {},
    head: { title, dateCreated: new Date().toUTCString() },
    outlines,
  });
}
