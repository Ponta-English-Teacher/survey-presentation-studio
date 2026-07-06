// Client-side only — must only be called from "use client" components.
//
// pdfjs-dist is dynamically imported inside the function body (not at module
// level) so that it is never evaluated during SSR or static prerendering.
// pdf.mjs has top-level browser APIs (DOMMatrix) that crash in Node.js.

/**
 * Converts each page of a PDF file into a JPEG data URL.
 * Returns an array ordered by page number (index 0 = page 1).
 */
export async function pdfToImages(
  file: File,
  onProgress?: (current: number, total: number) => void
): Promise<string[]> {
  const pdfjsLib = await import("pdfjs-dist");

  // Worker served from /public — no CDN dependency, always version-matched.
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });

  let pdf: Awaited<typeof loadingTask.promise>;
  try {
    pdf = await loadingTask.promise;
  } catch {
    throw new Error("Could not open the PDF. Check the file is not password-protected or corrupted.");
  }

  const images: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 });

    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({ canvas, viewport }).promise;

    images.push(canvas.toDataURL("image/jpeg", 0.80));
    onProgress?.(pageNum, pdf.numPages);
  }

  return images;
}
