/** Run only the extracted suites; scratch clones are provenance, never test inputs. */
import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["tests/**/*.test.ts", "packages/*/tests/**/*.test.ts"], testTimeout: 30000 },
});
