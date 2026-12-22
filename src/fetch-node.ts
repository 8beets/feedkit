// The Node.js build of the fetch entry point: the same API, with addresses checked while connecting.
import {
  fetchFeed as fetchFeedAnywhere,
  type FetchedFeed,
  type FetchFeedOptions,
} from "./fetch.js";
import { pinnedFetch } from "./pinned-fetch.js";

export * from "./fetch.js";

let publicFetch: typeof globalThis.fetch | undefined;

export function fetchFeed(
  input: string,
  options: FetchFeedOptions = {},
): Promise<FetchedFeed> {
  const fetch =
    options.fetch ??
    (options.allowPrivateAddresses
      ? globalThis.fetch
      : (publicFetch ??= pinnedFetch()));
  return fetchFeedAnywhere(input, { ...options, fetch });
}
