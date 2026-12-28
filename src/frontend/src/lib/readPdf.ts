import type { TextPiece } from "./bankStatement";

export class PdfPasswordError extends Error {
  constructor(readonly wrong: boolean) {
    super("PDF needs a password");
  }
}

/** Reads a PDF's text on this device. Nothing is uploaded. */
export async function readPdf(
  data: ArrayBuffer,
  password?: string,
): Promise<TextPiece[][]> {
  // Loaded only when a statement is opened. The legacy build also runs on
  // older iPhones.
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    // pdf.js takes over the buffer, so hand it a copy to allow a retry.
    data: new Uint8Array(data.slice(0)),
    password,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const pages: TextPiece[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(
        content.items.flatMap((item) =>
          "str" in item
            ? [
                {
                  text: item.str,
                  x: item.transform[4],
                  y: item.transform[5],
                  width: item.width,
                },
              ]
            : [],
        ),
      );
    }
    return pages;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new PdfPasswordError(password !== undefined);
    }
    throw error;
  } finally {
    await task.destroy();
  }
}
