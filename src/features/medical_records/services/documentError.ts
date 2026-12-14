/** A readable reason for a failed document request (the API answers { error, code }). */
export async function describeDocumentError(err: unknown): Promise<string> {
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
  if (!response) return 'Could not reach the server to load this document. Check your connection and try again.';
  let reason = '';
  const data = response.data;
  try {
    const parsed: unknown = data instanceof Blob ? JSON.parse(await data.text()) : data;
    if (parsed && typeof parsed === 'object') {
      const body = parsed as { error?: unknown; message?: unknown };
      const text = body.error ?? body.message;
      reason = typeof text === 'string' ? text : '';
    }
  } catch {
    // Not JSON: fall back to the status below.
  }
  if (reason) return reason;
  switch (response.status) {
    case 403:
      return 'You do not have permission to view this document.';
    case 404:
      return 'This document could not be found.';
    case 409:
      return 'This document is not stored in S3 and requires migration to S3 before it can be opened.';
    default:
      return 'The document could not be loaded from storage. Please try again.';
  }
}
