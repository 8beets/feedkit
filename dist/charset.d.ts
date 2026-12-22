/** Bytes that always contain a charset declaration, when a document has one. */
export declare const SNIFF_BYTES = 1024;
/**
 * A decoder for a document that starts with `head`. The bytes themselves win over the Content-Type
 * charset, which wins over the declaration in the document. Unknown labels fall back to UTF-8.
 */
export declare function decoderFor(head: Uint8Array, contentType: string | null): TextDecoder;
