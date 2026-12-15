import { win32 } from "node:path";
import { expect, it } from "vitest";
import { _inventoryPathKey, _inventoryDisplayChild } from "../src/commands/list.js";

it("matches Windows registry paths to scanned files across separator styles", () => {
  const registry = {
    root: String.raw`C:\projects\repo`,
    live: "scripts/agent-tools/registered",
    staged: ".claude/toolfab/staging/registered",
  };
  const claimed = new Set([
    _inventoryPathKey(Buffer.from(win32.resolve(registry.root, registry.live)), "win32"),
    _inventoryPathKey(Buffer.from(win32.resolve(registry.root, registry.staged)), "win32"),
  ]);
  const scanned = [
    String.raw`C:\projects\repo\scripts\agent-tools/registered`,
    String.raw`C:\projects\repo\.claude\toolfab\staging/registered`,
    String.raw`C:\projects\repo\scripts\agent-tools/orphan`,
  ];
  const unregistered = scanned.filter((path) => !claimed.has(_inventoryPathKey(Buffer.from(path), "win32")));
  expect(unregistered).toEqual([String.raw`C:\projects\repo\scripts\agent-tools/orphan`]);
});

it("keeps literal backslashes and invalid UTF-8 bytes distinct on POSIX", () => {
  const names = [Buffer.from('/tmp/file\\x'), Buffer.from('/tmp/file/x'), Buffer.from([0x2f, 0x74, 0x6d, 0x70, 0x2f, 0xff])];
  expect(new Set(names.map((path) => _inventoryPathKey(path, "linux"))).size).toBe(3);
});


it("emits the same Windows user paths as native path joining", () => {
  const root = String.raw`C:\Users\Example\AppData\toolfab\use-only-toolfab-to-run`;
  const registry = { registered: win32.join(root, "registered"), orphan: win32.join(root, "orphan") };
  const scanned = ["registered", "orphan"].map((name) => _inventoryDisplayChild(root, name, (...parts) => win32.join(...parts)));
  const claimed = new Set([_inventoryPathKey(Buffer.from(registry.registered), "win32")]);
  expect(scanned.filter((path) => !claimed.has(_inventoryPathKey(Buffer.from(path), "win32")))).toEqual([registry.orphan]);
  expect(scanned[1]).toBe(String.raw`C:\Users\Example\AppData\toolfab\use-only-toolfab-to-run\orphan`);
});
