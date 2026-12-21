// Lenient XML reading for feeds and OPML, on htmlparser2's XML mode (keeps document order, never throws on
// malformed input). Entities are decoded here with the full HTML set, because many feeds use &nbsp; and
// friends without declaring them; CDATA sections are taken literally.
import { DomUtils, parseDocument } from "htmlparser2";
import { isCDATA, isTag, isText } from "domhandler";
import { decodeHTML, decodeHTMLAttribute } from "entities";
/** Parse a document; returns its root element, or null when there is none. */
export function parseXml(xml) {
    const doc = parseDocument(xml, { xmlMode: true, decodeEntities: false });
    return doc.children.find(isTag) ?? null;
}
/** Direct child elements, optionally only those named `name`. */
export const children = (el, name) => el
    ? el.children.filter((c) => isTag(c) && (name === undefined || c.name === name))
    : [];
/** First direct child element named `name`. */
export const child = (el, name) => children(el, name)[0] ?? null;
/** An attribute's decoded value, or null. */
export const attr = (el, name) => {
    const v = el?.attribs[name];
    return v === undefined ? null : decodeHTMLAttribute(v);
};
function rawText(node) {
    if (isText(node))
        return decodeHTML(node.data);
    if (isCDATA(node))
        return node.children.map((c) => (isText(c) ? c.data : "")).join("");
    if (isTag(node))
        return node.children.map(rawText).join("");
    return "";
}
/** Trimmed text content (entities decoded, CDATA literal), or null when empty. */
export const text = (el) => el ? rawText(el).trim() || null : null;
/** The element's children serialised as XML, exactly as written (for Atom xhtml content). */
export const innerXml = (el) => DomUtils.getInnerHTML(el, { xmlMode: true, decodeEntities: false });
