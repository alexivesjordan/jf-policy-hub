import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/**/*.vitest.ts",
      "src/**/*.vitest.tsx",
      "src/lib/installs/product-lines.test.ts",
      "src/lib/installs/permissions.test.ts",
      "src/lib/installs/visit-pdf.test.ts",
      "src/lib/installs/visit-form.test.ts",
      "src/lib/installs/signature-image.test.ts",
      "src/lib/installs/field-grants.test.ts",
      "src/features/logistics/**/*.test.ts",
      "src/lib/hr/**/*.test.ts",
    ],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
