/**
 * CSV and other downloads stay uncompressed.
 * Next.js 16.4.6+ gzips route-handler bodies itself and drops a handler-set
 * Content-Encoding, so a pre-compressed body is delivered twice or as raw gzip.
 */
function withNoTransform(cacheControl: string) {
  if (/(?:^|,)\s*no-transform\s*(?:,|$)/i.test(cacheControl)) return cacheControl;
  return `${cacheControl}, no-transform`;
}

export function csvAttachment(body: string, filename: string, cacheControl = "private, no-store") {
  if (body.charCodeAt(0) === 0x1f && body.charCodeAt(1) === 0x8b) {
    throw new Error("CSV downloads must be plain text. Next.js compresses the response.");
  }
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": withNoTransform(cacheControl),
    },
  });
}
