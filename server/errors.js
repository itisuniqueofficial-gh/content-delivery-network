/** An error that maps directly to an API response. */
export class ApiError extends Error {
  /**
   * @param {number} status HTTP status code.
   * @param {string} code Stable machine-readable code.
   * @param {string} message Message safe to show to users.
   * @param {Record<string, string>} [headers]
   */
  constructor(status, code, message, headers = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}
