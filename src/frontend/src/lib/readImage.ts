/**
 * Reads the text in a picture, on the device. The picture itself is never
 * kept or sent anywhere from here. Tesseract is only loaded when it's needed.
 */

export interface TextLine {
  text: string;
  /** Top and bottom, in the picture's own pixels. */
  top: number;
  bottom: number;
}

/** Tesseract's page modes: one block of text, or loose pieces anywhere. */
type PageMode = "6" | "11";

interface Area {
  /** Left and right edges as a share of the width. */
  from: number;
  to: number;
  mode: PageMode;
}

const MAX_WIDTH = 1800;

/** Greyscale, and dark text on light: dark mode screenshots read far better. */
function prepare(image: ImageBitmap, { from, to }: Area) {
  const scale = Math.min(1, MAX_WIDTH / image.width);
  const left = Math.round(image.width * from);
  const width = Math.round(image.width * to) - left;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No canvas");
  ctx.drawImage(
    image,
    left,
    0,
    width,
    image.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const grey = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    data[i] = data[i + 1] = data[i + 2] = grey;
    sum += grey;
  }
  if (sum / (data.length / 4) < 128) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = data[i + 1] = data[i + 2] = 255 - data[i];
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return { canvas, scale };
}

/** The lines of text in each area, in the order the areas were given. */
export async function readImage(
  file: Blob,
  areas: Area[],
): Promise<TextLine[][]> {
  const image = await createImageBitmap(file);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { logger: () => {} });
  try {
    const result: TextLine[][] = [];
    for (const area of areas) {
      const { canvas, scale } = prepare(image, area);
      await worker.setParameters({
        tessedit_pageseg_mode: area.mode as never,
      });
      const { data } = await worker.recognize(canvas);
      result.push(
        data.lines
          .map((l) => ({
            text: l.text.trim(),
            top: l.bbox.y0 / scale,
            bottom: l.bbox.y1 / scale,
          }))
          .filter((l) => l.text),
      );
    }
    return result;
  } finally {
    image.close();
    await worker.terminate();
  }
}
