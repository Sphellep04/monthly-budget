import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useEffect, useRef, useState } from "react";
import { extractReceiptTotal } from "../lib/receiptAmount";
import { extractReceiptItems, sumItems } from "../lib/receiptItems";
import { supabase } from "../lib/supabaseClient";
import type { ReceiptItem } from "../types";
import { formatMoney } from "../types";

const TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

export interface Receipt {
  file: File;
  items: ReceiptItem[];
}

/** Keeps the photo. Returns where it was stored. */
export async function uploadReceipt(
  userId: string,
  file: File,
): Promise<string> {
  // Not the original name: storage refuses some characters in it.
  const path = `${userId}/${crypto.randomUUID()}.${file.type.split("/")[1]}`;
  const { error } = await supabase.storage
    .from("receipts")
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

/** Items that don't have a name or a price yet aren't saved. */
export const finishedItems = (items: ReceiptItem[]) =>
  items
    .map((i) => ({ ...i, name: i.name.trim() }))
    .filter((i) => i.name && i.cents !== 0);

interface Row {
  key: number;
  name: string;
  price: string;
}
let rowKey = 0;
const toRow = (item: ReceiptItem): Row => ({
  key: rowKey++,
  name: item.name,
  price: (item.cents / 100).toFixed(2),
});
const toItem = (row: Row): ReceiptItem => ({
  name: row.name,
  cents: Math.round((Number.parseFloat(row.price) || 0) * 100),
});

/** The list of what was bought, which can be corrected. */
export function ItemsEditor({
  items,
  totalCents,
  onChange,
}: {
  items: ReceiptItem[];
  totalCents: number;
  onChange: (items: ReceiptItem[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => items.map(toRow));
  const change = (next: Row[]) => {
    setRows(next);
    onChange(next.map(toItem));
  };
  const edit = (key: number, part: Partial<Row>) =>
    change(rows.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const sum = sumItems(rows.map(toItem));
  const gap = totalCents - sum;

  return (
    <div className="space-y-2">
      <p className="text-base font-semibold">What you bought</p>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-2">
            <Input
              aria-label={`Item ${i + 1}`}
              value={r.name}
              placeholder="Item"
              onChange={(e) => edit(r.key, { name: e.target.value })}
              className="h-11 min-w-0 flex-1 text-base"
            />
            <Input
              aria-label={`Price of item ${i + 1}`}
              type="number"
              inputMode="decimal"
              step="0.01"
              value={r.price}
              onChange={(e) => edit(r.key, { price: e.target.value })}
              className="h-11 w-24 text-base text-right tabular-nums"
            />
            <Button
              type="button"
              variant="ghost"
              aria-label={`Remove ${r.name || `item ${i + 1}`}`}
              className="h-11 w-9 p-0 text-lg"
              onClick={() => change(rows.filter((x) => x.key !== r.key))}
            >
              ×
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="ghost"
        className="h-11 px-3 text-base text-primary"
        onClick={() =>
          change([...rows, { key: rowKey++, name: "", price: "" }])
        }
      >
        Add an item
      </Button>
      {rows.length > 0 && totalCents > 0 && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {gap === 0
            ? "These add up to the amount."
            : gap > 0
              ? `${formatMoney(gap)} of the amount isn't listed. A faded line may have been missed.`
              : `These come to ${formatMoney(-gap)} more than the amount, so check the prices.`}
        </p>
      )}
    </div>
  );
}

/** Takes or picks a receipt photo and reads the total and the items off it. */
export function ReceiptCapture({
  receipt,
  totalCents,
  onChange,
  onTotal,
}: {
  receipt: Receipt | null;
  /** The expense's amount, to check the items against. */
  totalCents: number;
  onChange: (receipt: Receipt | null) => void;
  /** Called with the total on the receipt, when one was found. */
  onTotal?: (cents: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const file = receipt?.file;

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    if (!TYPES.includes(picked.type) || picked.size > MAX_BYTES) {
      setMessage("Use a JPG, PNG, GIF or WEBP photo of up to 10 MB.");
      return;
    }
    setMessage("");
    onChange({ file: picked, items: [] });
    setBusy(true);
    try {
      const { readImage } = await import("../lib/readImage");
      const [lines] = await readImage(picked, [{ from: 0, to: 1, mode: "6" }]);
      const text = lines.map((l) => l.text).join("\n");
      const items = extractReceiptItems(text);
      const total = extractReceiptTotal(text);
      onChange({ file: picked, items });
      if (total) onTotal?.(Math.round(Number(total) * 100));
      setMessage(
        items.length === 0
          ? "No items could be read. The photo is still kept, and you can type them in."
          : "Read from the photo. Check them, as receipts can be misread.",
      );
    } catch {
      setMessage(
        "The photo couldn't be read, but it's still kept with the expense.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        aria-label="Receipt photo"
        accept={TYPES.join(",")}
        className="hidden"
        onChange={handleFile}
      />
      {receipt && preview ? (
        <div className="flex items-center gap-3 rounded-2xl border border-border p-3">
          <img
            src={preview}
            alt="Your receipt"
            className="h-20 w-16 rounded-lg object-cover"
          />
          <span className="min-w-0 flex-1 text-base" aria-live="polite">
            {busy ? (
              <span className="flex items-center gap-2">
                <Spinner className="h-5 w-5" /> Reading it…
              </span>
            ) : (
              "Receipt added"
            )}
          </span>
          <Button
            type="button"
            variant="ghost"
            className="h-11 text-base"
            disabled={busy}
            onClick={() => {
              onChange(null);
              setMessage("");
            }}
          >
            Remove
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-12 w-full rounded-2xl text-base"
          onClick={() => inputRef.current?.click()}
        >
          Add a receipt photo
        </Button>
      )}
      {message && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {message}
        </p>
      )}
      {receipt && !busy && (
        <ItemsEditor
          key={`${receipt.file.name}-${receipt.file.lastModified}`}
          items={receipt.items}
          totalCents={totalCents}
          onChange={(items) => onChange({ ...receipt, items })}
        />
      )}
    </div>
  );
}

/** What was bought, folded away until it's tapped. */
export function ItemsList({
  items,
  open,
}: { items?: ReceiptItem[]; open?: boolean }) {
  if (!items?.length) return null;
  return (
    <details open={open} className="text-base">
      <summary className="cursor-pointer py-1 text-sm font-medium text-primary">
        {items.length} item{items.length !== 1 && "s"}
      </summary>
      <ul className="pb-1">
        {items.map((item, i) => (
          <li
            key={`${i}-${item.name}`}
            className="flex justify-between gap-3 py-0.5"
          >
            <span className="min-w-0 truncate">{item.name}</span>
            <span className="tabular-nums">{formatMoney(item.cents)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
