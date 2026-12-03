/**
 * Handing a file the browser drew to the person (docs/designstudio.md, "Getting a file"): Download and Make one for
 * each customer both end here.
 */

/** A drawn file's bytes, for a PDF or a zip to hold. */
export const bytesOf = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await blob.arrayBuffer());

/** Hands a file to the browser to save. */
export function hand(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
