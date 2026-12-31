/**
 * Saves a blob as a file through a temporary link.
 * @param blob The contents.
 * @param fileName The suggested file name.
 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves text as a file.
 * @param text The contents.
 * @param fileName The suggested file name.
 * @param type The MIME type.
 */
export function downloadText(text: string, fileName: string, type: string): void {
  downloadBlob(new Blob([text], { type }), fileName);
}
