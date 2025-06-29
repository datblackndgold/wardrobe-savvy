export async function withRetries<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  delayMs = 500
): Promise<T> {
  let attempt = 0;
  let lastErr: any;
  while (attempt < maxAttempts) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      attempt++;
      const backoff = delayMs * 2 ** (attempt - 1);
      console.warn(`Upload attempt ${attempt} failed; retrying in ${backoff}ms`, err);
      await new Promise(res => setTimeout(res, backoff));
    }
  }
  throw lastErr;
}
