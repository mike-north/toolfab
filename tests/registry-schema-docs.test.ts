/** Registry guidance describes when a shared execution grant remains in place. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("states that revocation retains a grant used by another approved entry", () => {
  const schema = readFileSync("plugins/toolfab/skills/toolfab/references/registry-schema.md", "utf8");
  const revoke = schema.split("### Revoke: demotion/retirement")[1]?.split("**Retired entries")[0] ?? "";
  expect(revoke).toMatch(/(?:keep|retain)[\s\S]{0,150}grant[\s\S]{0,150}another approved entry/i);
});

it("describes grant publication before the pin and rollback on publication failure", () => {
  const schema = readFileSync("plugins/toolfab/skills/toolfab/references/registry-schema.md", "utf8");
  const promotion = schema.split("### Revoke: demotion/retirement")[0] ?? "";
  expect(promotion).toMatch(/grant[\s\S]*publish[\s\S]*pin/i);
  expect(promotion).toMatch(/(?:roll(?:ed)? back|restor)[\s\S]{0,160}publication fail/i);
});

it("includes the interpreter among fields written on approval", () => {
  const schema = readFileSync("plugins/toolfab/skills/toolfab/references/registry-schema.md", "utf8");
  expect(schema).toMatch(/promotion tool only ever pins[\s\S]{0,200}`interpreter`/i);
});
