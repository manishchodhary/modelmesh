export interface RetryOptions {
  maxAttempts: number;
  delayMs: number;
  onAttemptError?: (attempt: number, error: unknown, nextDelayMs: number | null) => void;
}

export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  maxAttempts: number,
  delayMs: number,
  onAttemptError?: (attempt: number, error: unknown, nextDelayMs: number | null) => void,
  shouldRetry: (error: unknown) => boolean = () => true,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await operation(attempt);
      return result;
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts || !shouldRetry(error)) {
        onAttemptError?.(attempt, error, null);
        break;
      }
      const waitMs = delayMs * attempt;
      onAttemptError?.(attempt, error, waitMs);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
  }

  throw lastError;
}
