import { test } from "node:test";
import assert from "node:assert/strict";
import { BOM, csvCell, csvLine, csvStream } from "./csv.ts";

test("plain values pass through, missing values are empty", () => {
  assert.equal(csvCell("Pune"), "Pune");
  assert.equal(csvCell(139), "139");
  assert.equal(csvCell(-5), "-5"); // a number is never treated as a formula
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
  assert.equal(csvCell(Number.NaN), "");
  assert.equal(csvCell(new Date("2026-12-08T14:30:00Z")), "2026-12-08T14:30:00.000Z");
});

test("commas, quotes and line breaks are quoted", () => {
  assert.equal(csvCell("Sector 122, Noida"), '"Sector 122, Noida"');
  assert.equal(csvCell('The "Den"'), '"The ""Den"""');
  assert.equal(csvCell("line one\nline two"), '"line one\nline two"');
});

test("text that a spreadsheet would run as a formula stays text", () => {
  for (const evil of ["=HYPERLINK(\"x\")", "+91 98", "-1+1", "@SUM(A1)", "\tx", "\rx"]) {
    assert.ok(csvCell(evil).replace(/^"/, "").startsWith("'"), evil);
  }
  assert.equal(csvCell("=1,2"), "\"'=1,2\"");
});

test("unicode survives", () => {
  assert.equal(csvCell("₹139 · Café"), "₹139 · Café");
});

test("a stream is BOM + header + rows, CRLF terminated", async () => {
  async function* rows() {
    yield { a: 1, b: "x,y" };
    yield { a: 2, b: null };
  }
  const stream = csvStream(
    [
      { header: "a", value: (r: { a: number }) => r.a },
      { header: "b", value: (r: { b: string | null }) => r.b },
    ],
    rows(),
  );
  // Decode by hand: Response.text() silently drops the very BOM under test.
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  assert.equal(text, `${BOM}a,b\r\n1,"x,y"\r\n2,\r\n`);
  assert.equal(csvLine(["a", 1]), "a,1\r\n");
});

test("a stream over more rows than one chunk keeps every row", async () => {
  const rows = Array.from({ length: 1234 }, (_, i) => ({ i }));
  const text = await new Response(csvStream([{ header: "i", value: (r: { i: number }) => r.i }], rows)).text();
  const lines = text.trimEnd().split("\r\n");
  assert.equal(lines.length, 1235);
  assert.equal(lines.at(-1), "1233");
});
