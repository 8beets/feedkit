import { type Element } from "domhandler";
export type { Element };
/** Parse a document; returns its root element, or null when there is none. */
export declare function parseXml(xml: string): Element | null;
/** Direct child elements, optionally only those named `name`. */
export declare const children: (el: Element | null | undefined, name?: string) => Element[];
/** First direct child element named `name`. */
export declare const child: (el: Element | null | undefined, name: string) => Element | null;
/** An attribute's decoded value, or null. */
export declare const attr: (el: Element | null | undefined, name: string) => string | null;
/** Trimmed text content (entities decoded, CDATA literal), or null when empty. */
export declare const text: (el: Element | null | undefined) => string | null;
/** The element's children serialised as XML, exactly as written (for Atom xhtml content). */
export declare const innerXml: (el: Element) => string;
