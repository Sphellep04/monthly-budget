import languageUrl from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import coreUrl from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import fastCoreUrl from "tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url";
import workerUrl from "tesseract.js/dist/worker.min.js?url";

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

/** Tesseract's page modes: a column, a block, or loose pieces anywhere. */
type PageMode = "4" | "6" | "11";

export interface Area {
  /** Left and right edges as a share of the width. */
  from: number;
  to: number;
  mode: PageMode;
  /** A photo of paper: shadows are evened out first. */
  photo?: boolean;
  /** Straightens a tilted photo. */
  straighten?: boolean;
}

interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

/** Safari can refuse a file here that it will happily show as a picture. */
async function openPicture(file: Blob): Promise<Picture> {
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  }
}

/**
 * Sets every spot against the brightness around it, so a shadow or a hand in
 * the picture doesn't drown the print.
 */
function evenOut({ data, width, height }: ImageData) {
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i++) {
    grey[i] =
      data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  }
  // Running totals, so the average of any block takes four look-ups.
  const row = width + 1;
  const sums = new Float64Array(row * (height + 1));
  for (let y = 0; y < height; y++) {
    let line = 0;
    for (let x = 0; x < width; x++) {
      line += grey[y * width + x];
      sums[(y + 1) * row + x + 1] = sums[y * row + x + 1] + line;
    }
  }
  const reach = Math.round(width / 30);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - reach);
    const bottom = Math.min(height, y + reach + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - reach);
      const right = Math.min(width, x + reach + 1);
      const around =
        (sums[bottom * row + right] -
          sums[top * row + right] -
          sums[bottom * row + left] +
          sums[top * row + left]) /
        ((right - left) * (bottom - top));
      const at = y * width + x;
      const level = (grey[at] / (around || 1) - 0.55) / 0.45;
      data[at * 4] =
        data[at * 4 + 1] =
        data[at * 4 + 2] =
          Math.max(0, Math.min(255, level * 255));
    }
  }
}

const MAX_WIDTH = 1800;

/** Greyscale, and dark text on light: dark mode screenshots read far better. */
function prepare(image: Picture, { from, to, photo }: Area) {
  const scale = Math.min(1, MAX_WIDTH / image.width);
  const left = Math.round(image.width * from);
  const width = Math.round(image.width * to) - left;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No canvas");
  ctx.drawImage(
    image.source,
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
  if (photo) {
    evenOut(pixels);
    ctx.putImageData(pixels, 0, 0);
    return { canvas, scale };
  }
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

/** Newer phones can use a build of the reader that's several times faster. */
function hasFastPath(): boolean {
  // The smallest program that uses the instructions it needs (SIMD).
  return WebAssembly.validate(
    new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10,
      1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
    ]),
  );
}

export interface Reader {
  read: (file: Blob, area: Area) => Promise<TextLine[]>;
  close: () => Promise<void>;
}

/** Everything it needs comes with the app, not from another site. */
export async function openReader(): Promise<Reader> {
  const { createWorker } = await import("tesseract.js");
  const full = (url: string) => new URL(url, location.href).href;
  const worker = await createWorker("eng", 1, {
    workerPath: full(workerUrl),
    corePath: full(hasFastPath() ? fastCoreUrl : coreUrl),
    // It asks for "eng.traineddata.gz" in this folder by itself, so the build
    // keeps that name (see vite.config).
    langPath: full(languageUrl).replace(/\/[^/]*$/, ""),
    workerBlobURL: false,
    cacheMethod: "none",
    logger: () => {},
  });
  return {
    async read(file, area) {
      const picture = await openPicture(file);
      try {
        const { canvas, scale } = prepare(picture, area);
        await worker.setParameters({
          tessedit_pageseg_mode: area.mode as never,
        });
        const { data } = await worker.recognize(canvas, {
          rotateAuto: !!area.straighten,
        });
        return data.lines
          .map((l) => ({
            text: l.text.trim(),
            top: l.bbox.y0 / scale,
            bottom: l.bbox.y1 / scale,
          }))
          .filter((l) => l.text);
      } finally {
        picture.close();
      }
    },
    close: async () => {
      await worker.terminate();
    },
  };
}

/** Phones save screenshots as PNG, and a whole screen is taller than a photo. */
export async function isScreenshot(file: Blob): Promise<boolean> {
  if (file.type === "image/png") return true;
  const picture = await openPicture(file);
  picture.close();
  return picture.height / picture.width > 1.7;
}
