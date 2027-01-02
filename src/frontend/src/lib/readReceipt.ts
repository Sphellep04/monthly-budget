import { toLocalISODate } from "./localDate";
import type { Area, Reader } from "./readImage";
import { type ReceiptReading, readReceiptText } from "./receiptText";

const whole = { from: 0, to: 1, photo: true } as const;
/** Ways to read a photo, best first. Creases and tilt decide which works. */
const WAYS: Area[] = [
  { ...whole, mode: "4" },
  { ...whole, mode: "4", straighten: true },
  { ...whole, mode: "6" },
  { from: 0, to: 1, mode: "6" },
];

/**
 * Reads the photos of one purchase, trying harder until the items add up to
 * the total. Returns the text too, and the photo the items were read from.
 */
export async function readReceipt(
  reader: Reader,
  files: File[],
): Promise<ReceiptReading & { texts: string[]; file: File }> {
  const today = toLocalISODate();
  const texts: string[] = [];
  const sources: File[] = [];
  let reading = readReceiptText([], today);
  for (const way of WAYS) {
    for (const file of files) {
      const lines = await reader.read(file, way);
      texts.push(lines.map((l) => l.text).join("\n"));
      sources.push(file);
    }
    reading = readReceiptText(texts, today);
    if (reading.addsUp) break;
  }
  return { ...reading, texts, file: sources[reading.from] ?? files[0] };
}
