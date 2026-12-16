import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

describe("Next.js 16.5.2 pin", () => {
  it("pins next and eslint-config-next to exactly 16.5.2", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.dependencies.next).toBe("16.5.2");
    expect(pkg.devDependencies["eslint-config-next"]).toBe("16.5.2");
    expect(pkg.dependencies.next.startsWith("^") || pkg.dependencies.next.startsWith("~")).toBe(false);
  });

  it("keeps cache components, partial prefetch, and commercial-invoice file tracing", () => {
    expect(nextConfig.cacheComponents).toBe(true);
    expect(nextConfig.partialPrefetching).toBe(true);
    const files = nextConfig.outputFileTracingIncludes?.["/api/logistics/commercial-invoices/**"] ?? [];
    expect(files).toContain("./src/features/logistics/commercial-invoice/fonts/**/*");
    expect(files).toContain("./src/features/logistics/commercial-invoice/assets/**/*");
    expect(files).toContain("./public/brand/jordan-wordmark.png");
  });
});
