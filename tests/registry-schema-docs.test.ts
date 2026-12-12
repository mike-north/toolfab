/** Registry guidance describes when a shared execution grant remains in place. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("states that revocation retains a grant used by another approved entry", () => {
  const schema = readFileSync("plugins/toolfab/skills/toolfab/references/registry-schema.md", "utf8");
  const revoke = schema.split("### Revoke: demotion/retirement")[1]?.split("**Retired entries")[0] ?? "";
  expect(revoke).toMatch(/(?:keep|retain)[\s\S]{0,150}grant[\s\S]{0,150}another approved entry/i);
});
