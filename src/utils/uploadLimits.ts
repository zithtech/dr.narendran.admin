/**
 * Single client-side upload size limit for every file picker in the app.
 *
 * 10 MB is the smallest limit any backend upload route enforces (patients,
 * doctors, settings, prescription templates, /upload), so a file that passes
 * here is never rejected by the server for its size.
 */
export const MAX_UPLOAD_SIZE_MB = 10;
export const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Returns an error message when the file is over the limit, otherwise null.
 * Use it before every upload: `const err = getUploadSizeError(file); if (err) { show(err); return; }`
 */
export function getUploadSizeError(file: Pick<File, 'size'> & { name?: string }): string | null {
  if (file.size <= MAX_UPLOAD_SIZE_BYTES) return null;
  const label = file.name ? `"${file.name}"` : 'File';
  return `${label} exceeds the ${MAX_UPLOAD_SIZE_MB} MB limit (${formatSize(file.size)}).`;
}
