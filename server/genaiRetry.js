const MAX_ATTEMPTS = 3;
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

const delay = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function generateContentWithRetry(generateContent, request, wait = delay) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await generateContent(request);
    } catch (error) {
      if (
        !RETRYABLE_STATUS_CODES.has(Number(error?.status)) ||
        attempt === MAX_ATTEMPTS
      ) {
        throw error;
      }
      await wait(1000 * 2 ** (attempt - 1));
    }
  }
  throw new Error("Gemini generation retry limit reached.");
}
