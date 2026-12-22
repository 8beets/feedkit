import { type FetchedFeed, type FetchFeedOptions } from "./fetch.js";
export * from "./fetch.js";
export declare function fetchFeed(input: string, options?: FetchFeedOptions): Promise<FetchedFeed>;
