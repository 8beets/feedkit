export interface DiscoveredFeed {
    url: string;
    title: string | null;
    type: string;
}
export declare function discoverFeeds(html: string, pageUrl: string): DiscoveredFeed[];
/** Common feed locations to probe when a page advertises none. */
export declare function guessFeedUrls(pageUrl: string): string[];
