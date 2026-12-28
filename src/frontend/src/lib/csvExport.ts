/**
 * Quotes a CSV field. Text starting with =, +, - or @ gets a leading
 * apostrophe, because Excel would otherwise run it as a formula - and notes
 * can come straight from a bank message.
 */
export function csvField(value: string): string {
  const isNumber = /^-?\d+(\.\d+)?$/.test(value);
  const safe = !isNumber && /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(
  filename: string,
  header: string[],
  rows: string[][],
): void {
  const csv = [header, ...rows]
    .map((row) => row.map(csvField).join(","))
    .join("\r\n");
  // The byte order mark is what makes Excel read it as UTF-8.
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
