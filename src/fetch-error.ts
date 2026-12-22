export type FetchCode =
  | "INVALID_URL"
  | "UNSUPPORTED_SCHEME"
  | "URL_HAS_CREDENTIALS"
  /** The URL, a redirect or the DNS answer points at a private or reserved address. */
  | "PRIVATE_ADDRESS"
  /** The `resolve` option returned no addresses. */
  | "HOST_NOT_FOUND"
  | "INVALID_REDIRECT"
  | "TOO_MANY_REDIRECTS"
  /** The runtime hides redirects, as browsers do, so their targets can't be checked. */
  | "OPAQUE_REDIRECT"
  /** A status other than 2xx or 304. */
  | "HTTP_STATUS"
  /** `maxBytes` was reached before a complete item. */
  | "TOO_LARGE";

export class FeedFetchError extends Error {
  override readonly name = "FeedFetchError";
  readonly code: FetchCode;
  /** The response status, for HTTP_STATUS and INVALID_REDIRECT. */
  readonly status: number | null;
  /** The Retry-After header as sent, for `retryAfterSeconds`. */
  readonly retryAfter: string | null;
  constructor(code: FetchCode, response?: Response) {
    super(response ? `${code}: ${response.status}` : code);
    this.code = code;
    this.status = response?.status ?? null;
    this.retryAfter = response?.headers.get("retry-after") ?? null;
  }
}
