import { gzipSync, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { csvAttachment } from "@/lib/download-response";

const csv = "sku,product_name\nJF-1,\"Lat, pulldown\"\n";

/** What a client sees after honouring a single Content-Encoding. */
function decodeDownload(body: Buffer, encoding: string | null) {
  const once = encoding === "gzip" ? gunzipSync(body) : body;
  return once.toString("utf8");
}

describe("csv downloads", () => {
  it("returns readable csv with the download headers and no content-encoding", async () => {
    const response = csvAttachment(csv, "sku-effort.csv");
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="sku-effort.csv"');
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store, no-transform");
    const raw = Buffer.from(await response.arrayBuffer());
    expect(raw.subarray(0, 2)).not.toEqual(Buffer.from([0x1f, 0x8b]));
    expect(raw.toString("utf8")).toBe(csv);
    expect(decodeDownload(gzipSync(raw), "gzip")).toBe(csv);
  });

  it("refuses a body that is already gzipped", () => {
    const gzipped = gzipSync(csv).toString("latin1");
    expect(() => csvAttachment(gzipped, "packaging.csv")).toThrow(/plain text/);
  });

  it("treats a second gzip layer as an unreadable download", () => {
    const twice = gzipSync(gzipSync(csv));
    const once = decodeDownload(twice, "gzip");
    expect(once.charCodeAt(0)).toBe(0x1f);
    expect(once.startsWith("sku,")).toBe(false);
  });
});
