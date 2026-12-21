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
export declare function parseOpmlDocument(source: string | Uint8Array, options?: OpmlOptions): OpmlDocument;
export interface OpmlEntry {
    xmlUrl: string;
    title: string | null;
    htmlUrl: string | null;
    folder: string | null;
}
export declare function flattenOpml(doc: OpmlDocument, { deduplicate }?: Pick<OpmlOptions, "deduplicate">): OpmlEntry[];
export declare function parseOpml(source: string | Uint8Array, options?: OpmlOptions): OpmlEntry[];
export declare function stringifyOpml(doc: OpmlDocument): string;
export interface OpmlFolder {
    name: string | null;
    feeds: {
        title: string;
        xmlUrl: string;
        htmlUrl: string | null;
    }[];
}
export declare function buildOpml(title: string, folders: OpmlFolder[]): string;
export {};
