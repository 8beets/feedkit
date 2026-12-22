export class FeedFetchError extends Error {
    name = "FeedFetchError";
    code;
    /** The response status, for HTTP_STATUS and INVALID_REDIRECT. */
    status;
    /** The Retry-After header as sent, for `retryAfterSeconds`. */
    retryAfter;
    constructor(code, response) {
        super(response ? `${code}: ${response.status}` : code);
        this.code = code;
        this.status = response?.status ?? null;
        this.retryAfter = response?.headers.get("retry-after") ?? null;
    }
}
