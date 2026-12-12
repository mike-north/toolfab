/** Release policy tests use real files and the installed Changesets planner. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

/** Every failure must explain the 0.x rule and the absence of a bypass. */
const policy =
  /stays in the 0\.x series until the package contracts are declared stable.*no override flag/is;
/** Fixtures invoke the same release gate entrypoint as CI, independently of their own working directory. */
const gate = resolve("scripts/check-release.ts");
/** Fixture workspaces inherit the real Changesets policy rather than a reduced test-only configuration. */
/**
 * Gate fixtures exercise version planning, not changelog rendering. The repository changelog
 * generator queries GitHub and needs a token, so fixtures use the built-in generator.
 */
const baseConfig: unknown = JSON.parse(await readFile(".changeset/config.json", "utf8"));
const config = JSON.stringify({
  ...(isRecord(baseConfig) ? baseConfig : {}),
  changelog: "@changesets/cli/changelog",
});

/** Isolate fixture writes inside this worktree and remove them even on failure. */
async function fixture(
  version: string,
  bump: string | undefined,
  run: (root: string) => Promise<void> | void,
): Promise<void> {
  await mkdir(".tmp", { recursive: true });
  const root = await mkdtemp(resolve(".tmp/release-gates-"));
  try {
    await mkdir(join(root, ".changeset"));
    await mkdir(join(root, "packages/example"), { recursive: true });
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "fixture", version: "0.0.0", private: true }),
    );
    await writeFile(
      join(root, "pnpm-workspace.yaml"),
      "packages:\n  - packages/*\n",
    );
    await writeFile(join(root, ".changeset/config.json"), config);
    await writeFile(
      join(root, "packages/example/package.json"),
      JSON.stringify({ name: "example", version }),
    );
    if (bump !== undefined) {
      await writeFile(
        join(root, ".changeset/change.md"),
        `---\n"example": ${bump}\n---\nA deliberate behavior change.\n`,
      );
    }
    git(root, ["init", "-b", "main"]);
    git(root, ["add", "."]);
    git(root, ["commit", "-m", "Fixture baseline"]);
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** Git history belongs to each fixture; no test may consult the enclosing worktree. */
function git(root: string, args: readonly string[]): string {
  const result = spawnSync(
    "git",
    ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Mike North",
        GIT_AUTHOR_EMAIL: "michael.l.north@gmail.com",
        GIT_COMMITTER_NAME: "Mike North",
        GIT_COMMITTER_EMAIL: "michael.l.north@gmail.com",
      },
    },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}

/** Installed release tooling supplies the independent oracle for fixture outcomes. */
function changeset(
  root: string,
  args: readonly string[],
  fails = false,
): string {
  const result = spawnSync(
    process.execPath,
    [new URL(import.meta.resolve("@changesets/cli/bin.js")).pathname, ...args],
    { cwd: root, encoding: "utf8" },
  );
  assert.ifError(result.error);
  const output = result.stdout + result.stderr;
  assert.equal(result.status, fails ? 1 : 0, output);
  return output;
}

/** Exercise the same process exit and diagnostics that CI relies on. */
function check(root: string, mode: string, fails: boolean): string {
  const result = spawnSync(process.execPath, [gate, mode], {
    cwd: root,
    encoding: "utf8",
  });
  assert.ifError(result.error);
  const output = result.stdout + result.stderr;
  assert.equal(result.status, fails ? 1 : 0, output);
  if (fails) {
    assert.match(output, policy);
  }
  return output;
}

/**
 * The repository states its private-package handling instead of inheriting the Changesets
 * default: private packages are neither versioned nor tagged. The root package is private and
 * outside the workspace globs, and the plugin carries its own version record, so no private
 * package takes part in a release plan. Release fixtures copy this configuration.
 */
await test("changeset config pins private packages to neither versioned nor tagged", () => {
  assert.ok(isRecord(baseConfig));
  assert.deepEqual(baseConfig["privatePackages"], { version: false, tag: false });
  // The scoped CLI package must publish publicly.
  assert.equal(baseConfig["access"], "public");
});

/** The release flow advances the plugin version only when its content no longer matches the record. */
await test("plugin --advance moves to the next patch version exactly when the plugin tree changed", async () => {
  await fixture("0.8.0", undefined, async (root) => {
    const hosts = [".claude-plugin", ".codex-plugin", ".cursor-plugin", ".plugin"];
    await mkdir(join(root, "plugins/toolfab/skills"), { recursive: true });
    await writeFile(join(root, "plugins/toolfab/version.json"), '{"version":"0.9.0"}\n');
    await writeFile(join(root, "plugins/toolfab/skills/guide.md"), "Original guidance.\n");
    for (const host of hosts) {
      await mkdir(join(root, "plugins/toolfab", host));
      await writeFile(join(root, "plugins/toolfab", host, "plugin.json"), '{"name":"toolfab","version":"0.9.0"}\n');
    }
    const stamp = (...args: string[]): string => {
      const result = spawnSync(process.execPath, [resolve("scripts/build-plugin-version.ts"), ...args], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      return result.stdout;
    };
    const versions = async (): Promise<string[]> => {
      const found = [JSON.parse(await readFile(join(root, "plugins/toolfab/version.json"), "utf8")) as unknown];
      for (const host of hosts) found.push(JSON.parse(await readFile(join(root, "plugins/toolfab", host, "plugin.json"), "utf8")) as unknown);
      return found.map((value) => (isRecord(value) ? String(value["version"]) : "invalid"));
    };
    git(root, ["add", "."]);
    stamp();
    // Unchanged content keeps its identity, however often the flow runs.
    stamp("--advance");
    assert.deepEqual(await versions(), Array(5).fill("0.9.0"));
    // Changed content gets the next patch version, in the record and in every host manifest.
    await writeFile(join(root, "plugins/toolfab/skills/guide.md"), "Changed guidance.\n");
    stamp("--advance");
    assert.deepEqual(await versions(), Array(5).fill("0.9.1"));
    // The advanced identity is stable until the content changes again.
    stamp("--advance");
    assert.deepEqual(await versions(), Array(5).fill("0.9.1"));
    // Unknown arguments are refused rather than ignored.
    const refused = spawnSync(process.execPath, [resolve("scripts/build-plugin-version.ts"), "--bump"], { cwd: root, encoding: "utf8" });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /Usage/);
  });
});

await test("G1 rejects a major changeset", async () => {
  await fixture("0.2.0", "major", (root) => {
    check(root, "changesets", true);
  });
});

await test("G2 rejects existing 1.0.0 and later versions, including prereleases", async () => {
  for (const version of ["1.0.0", "2.3.0", "1.0.0-beta.1"]) {
    await fixture(version, undefined, (root) => {
      check(root, "versions", true);
    });
  }
});

await test("G2 rejects the real Changesets projection from 0.x to 1.0.0", async () => {
  await fixture("0.2.0", "major", (root) => {
    assert.match(check(root, "versions", true), /1\.0\.0/);
  });
});

await test("a 0.x manifest and minor changeset pass both gates", async () => {
  await fixture("0.2.0", "minor", (root) => {
    check(root, "changesets", false);
    check(root, "versions", false);
  });
});

await test("G1 checks nested changesets and quoted bumps", async () => {
  await fixture("0.2.0", undefined, async (root) => {
    await mkdir(join(root, ".changeset/nested"));
    await writeFile(
      join(root, ".changeset/nested/major.md"),
      "---\n'example': 'major' # breaking\n---\nChange.\n",
    );
    check(root, "changesets", true);
  });
});

await test("G1 accepts empty changesets and does not mistake prose for a bump", async () => {
  await fixture("0.2.0", "minor", async (root) => {
    await writeFile(
      join(root, ".changeset/empty.md"),
      "---\n---\nexample: major\n",
    );
    check(root, "changesets", false);
  });
});

await test("G1 fails closed on malformed frontmatter", async () => {
  await fixture("0.2.0", "unknown", (root) => {
    check(root, "changesets", true);
  });
});

await test("G2 checks publishable manifests outside workspace globs", async () => {
  await fixture("0.2.0", undefined, async (root) => {
    await mkdir(join(root, "tools"));
    await writeFile(
      join(root, "tools/package.json"),
      '{"name":"tool","version":"1.0.0"}',
    );
    check(root, "versions", true);
  });
});

/** Publication eligibility never grants an exception to the project's version boundary. */
const manifestLocations: readonly string[] = [
  "package.json",
  "packages/example/package.json",
  "tools/package.json",
];
/** Publication eligibility must not exempt either public or private packages from the version boundary. */
const privacyStates: readonly boolean[] = [true, false];

for (const location of manifestLocations) {
  for (const privatePackage of privacyStates) {
    await test(`G2 rejects non-0.x or invalid versions at ${location}, private=${String(privatePackage)}`, async () => {
      for (const version of [
        "1.0.0",
        "5.0.0",
        "1.0.0-beta.1",
        "invalid",
        undefined,
      ]) {
        await fixture("0.2.0", undefined, async (root) => {
          const path = join(root, location);
          await mkdir(dirname(path), { recursive: true });
          await writeFile(
            path,
            JSON.stringify({
              name: location === "package.json" ? "fixture" : "example",
              version,
              private: privatePackage,
            }),
          );
          const output = check(root, "versions", true);
          assert.ok(output.includes(path), output);
        });
      }
    });
  }
}

await test("G2 accepts valid 0.x private and publishable manifests, including the root", async () => {
  for (const location of manifestLocations) {
    for (const privatePackage of privacyStates) {
      await fixture("0.2.0", "minor", async (root) => {
        const path = join(root, location);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(
          path,
          JSON.stringify({
            name: location === "package.json" ? "fixture" : "example",
            version: "0.2.0",
            private: privatePackage,
          }),
        );
        check(root, "changesets", false);
        check(root, "versions", false);
      });
    }
  }
});

await test("G2 fails closed for invalid versions and planner errors", async () => {
  await fixture("invalid", undefined, (root) => {
    check(root, "versions", true);
  });
  await fixture("0.2.0", "unknown", (root) => {
    check(root, "versions", true);
  });
});

await test("the version command produces a 0.x version and changelog", async () => {
  await fixture("0.2.0", "minor", async (root) => {
    check(root, "changesets", false);
    check(root, "versions", false);
    const result = spawnSync(
      process.execPath,
      [
        new URL(import.meta.resolve("@changesets/cli/bin.js")).pathname,
        "version",
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    // Parsed metadata is untrusted until its structure has been checked.
    const manifest: unknown = JSON.parse(
      await readFile(join(root, "packages/example/package.json"), "utf8"),
    );
    assert.ok(
      typeof manifest === "object" &&
        manifest !== null &&
        "version" in manifest,
    );
    assert.equal(manifest.version, "0.3.0");
    assert.match(
      await readFile(join(root, "packages/example/CHANGELOG.md"), "utf8"),
      /0\.3\.0/,
    );
    check(root, "versions", false);
  });
});

await test("G1 accepts the installed CLI empty changeset and major prose", async () => {
  await fixture("0.8.0", undefined, async (root) => {
    changeset(root, ["add", "--empty"]);
    const name = (await readdir(join(root, ".changeset"))).find((name) =>
      name.endsWith(".md"),
    );
    assert.ok(name);
    const path = join(root, ".changeset", name);
    assert.match(await readFile(path, "utf8"), /^---\n\s*---\s*$/);
    check(root, "changesets", false);
    await writeFile(path, "---\n---\nexample: major\n");
    check(root, "changesets", false);
    await writeFile(path, '---\n"example": major\n---\n');
    assert.match(
      check(root, "changesets", true),
      /Major changeset is forbidden/,
    );
  });
});

await test("G2 validates complete SemVer independently of the major boundary", async () => {
  for (const version of [
    "0.8.0-rc..1",
    "0.8.0-01",
    "0.08.0",
    "0.8.00",
    "0.8.0-",
    "0.8.0+",
    "0.8.0+a..b",
    "0.8.0-rc_1",
  ]) {
    await fixture(version, undefined, (root) => {
      assert.match(
        check(root, "versions", true),
        /must have a valid 0.x version/,
      );
    });
  }
  for (const version of [
    "0.8.0-rc.1",
    "0.8.0-0",
    "0.8.0-01a",
    "0.8.0+01.build",
    "0.8.0-rc.1+build.2",
  ]) {
    await fixture(version, undefined, (root) => {
      changeset(root, ["status", "--output=plan.json"]);
      check(root, "versions", false);
    });
  }
});

await test("G2 accepts a shallow detached checkout without main history", async () => {
  await fixture("0.8.0", undefined, (root) => {
    const clone = join(root, "checkout");
    git(root, ["clone", "--depth=1", "--no-local", `file://${root}`, clone]);
    git(clone, ["checkout", "--detach"]);
    git(clone, ["update-ref", "-d", "refs/heads/main"]);
    git(clone, ["update-ref", "-d", "refs/remotes/origin/main"]);
    assert.equal(
      git(clone, ["rev-parse", "--is-shallow-repository"]).trim(),
      "true",
    );
    assert.match(
      changeset(clone, ["status", "--output=plan.json"], true),
      /main|diverged/i,
    );
    check(clone, "versions", false);
  });
});

await test("G2 accepts an empty next plan after Version Packages consumes changesets", async () => {
  await fixture("0.8.0", "minor", async (root) => {
    git(root, ["checkout", "-b", "version-packages"]);
    changeset(root, ["status", "--output=before.json"]);
    changeset(root, ["version"]);
    git(root, ["add", "packages", ".changeset"]);
    git(root, ["commit", "-m", "Apply package versions"]);
    assert.match(
      changeset(root, ["status", "--output=after.json"], true),
      /no changesets were found/,
    );
    const manifest: unknown = JSON.parse(
      await readFile(join(root, "packages/example/package.json"), "utf8"),
    );
    assert.ok(
      typeof manifest === "object" &&
        manifest !== null &&
        "version" in manifest,
    );
    assert.equal(manifest.version, "0.9.0");
    check(root, "versions", false);
  });
});

await test("G2 agrees with installed status and version for fixed, dependency, and prerelease plans", async () => {
  for (const prerelease of [false, true]) {
    await fixture("0.8.0", "minor", async (root) => {
      await mkdir(join(root, "packages/dependent"));
      await writeFile(
        join(root, "packages/dependent/package.json"),
        JSON.stringify({
          name: "dependent",
          version: "0.7.0",
          dependencies: { example: "workspace:^" },
        }),
      );
      const settings: unknown = JSON.parse(config);
      assert.ok(typeof settings === "object" && settings !== null);
      await writeFile(
        join(root, ".changeset/config.json"),
        JSON.stringify({ ...settings, fixed: [["example", "dependent"]] }),
      );
      if (prerelease) {
        changeset(root, ["pre", "enter", "next"]);
      }
      changeset(root, ["status", "--output=oracle.json"]);
      const plan: unknown = JSON.parse(
        await readFile(join(root, "oracle.json"), "utf8"),
      );
      assert.ok(
        typeof plan === "object" &&
          plan !== null &&
          "releases" in plan &&
          Array.isArray(plan.releases),
      );
      assert.equal(plan.releases.length, 2);
      for (const entry of plan.releases) {
        const release: unknown = entry;
        assert.ok(
          typeof release === "object" &&
            release !== null &&
            "newVersion" in release,
        );
        assert.equal(release.newVersion, prerelease ? "0.9.0-next.0" : "0.9.0");
      }
      check(root, "versions", false);
      changeset(root, ["version"]);
      for (const name of ["example", "dependent"]) {
        const manifest: unknown = JSON.parse(
          await readFile(join(root, "packages", name, "package.json"), "utf8"),
        );
        assert.ok(
          typeof manifest === "object" &&
            manifest !== null &&
            "version" in manifest,
        );
        assert.equal(manifest.version, prerelease ? "0.9.0-next.0" : "0.9.0");
      }
    });
  }
});

await test("G2 preserves dependency-only propagation and fails closed on invalid config", async () => {
  await fixture("0.8.0", "minor", async (root) => {
    await mkdir(join(root, "packages/dependent"));
    await writeFile(
      join(root, "packages/dependent/package.json"),
      JSON.stringify({
        name: "dependent",
        version: "0.7.0",
        dependencies: { example: "0.8.0" },
      }),
    );
    changeset(root, ["status", "--output=oracle.json"]);
    const plan: unknown = JSON.parse(
      await readFile(join(root, "oracle.json"), "utf8"),
    );
    assert.ok(
      typeof plan === "object" &&
        plan !== null &&
        "releases" in plan &&
        Array.isArray(plan.releases),
    );
    assert.equal(plan.releases.length, 2);
    for (const entry of plan.releases) {
      const release: unknown = entry;
      assert.ok(
        typeof release === "object" &&
          release !== null &&
          "name" in release &&
          "newVersion" in release,
      );
      assert.equal(
        release.newVersion,
        release.name === "example" ? "0.9.0" : "0.7.1",
      );
    }
    check(root, "versions", false);
    await writeFile(
      join(root, ".changeset/config.json"),
      '{"fixed": "invalid"}',
    );
    assert.match(check(root, "versions", true), /Invalid Changesets config/);
  });
});

/** Persisted fixture metadata is untrusted until its object shape is established. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

await test("the CLI and direct dependency resolve the identical installed planner source", async (context) => {
  const cliPackagePath = fileURLToPath(
    import.meta.resolve("@changesets/cli/package.json"),
  );
  const cliOrigin = join(dirname(cliPackagePath), "dist/status.mjs");
  // Resolve from the actual status module's origin, rather than assuming root hoisting.
  const fromCli = createRequire(cliOrigin);
  const cliPlanner = await realpath(
    fromCli.resolve("@changesets/assemble-release-plan"),
  );
  const directPlanner = await realpath(
    fileURLToPath(import.meta.resolve("@changesets/assemble-release-plan")),
  );
  assert.equal(cliPlanner, directPlanner);
  const cliPlannerPackagePath = await realpath(
    fromCli.resolve("@changesets/assemble-release-plan/package.json"),
  );
  const directPlannerPackagePath = await realpath(
    fileURLToPath(
      import.meta.resolve("@changesets/assemble-release-plan/package.json"),
    ),
  );
  assert.equal(cliPlannerPackagePath, directPlannerPackagePath);
  const cliManifest: unknown = JSON.parse(
    await readFile(cliPackagePath, "utf8"),
  );
  const plannerManifest: unknown = JSON.parse(
    await readFile(cliPlannerPackagePath, "utf8"),
  );
  assert.ok(isRecord(cliManifest) && isRecord(plannerManifest));
  assert.equal(cliManifest['version'], "3.0.3");
  assert.equal(plannerManifest['version'], "7.0.0");
  const cliSource = await readFile(cliPlanner);
  const directSource = await readFile(directPlanner);
  const cliHash = createHash("sha256").update(cliSource).digest("hex");
  const directHash = createHash("sha256").update(directSource).digest("hex");
  assert.equal(cliHash, directHash);
  assert.match(
    await readFile(cliOrigin, "utf8"),
    /import \{ assembleReleasePlan \} from "@changesets\/assemble-release-plan"/,
  );
  const lines = cliSource.toString("utf8").split("\n");
  const patchCases = lines
    .slice(94, 100)
    .map((line, index) => `${String(index + 95)}: ${line}`)
    .join("\n");
  assert.match(
    patchCases,
    /case "dependencies":[\s\S]*case "optionalDependencies":[\s\S]*case "peerDependencies":[\s\S]*type = "patch"/,
  );
  context.diagnostic(
    `Planner identity: ${JSON.stringify({ cliPackagePath, cliVersion: cliManifest['version'], cliOrigin, cliPlanner, directPlanner, cliPlannerPackagePath, directPlannerPackagePath, plannerVersion: plannerManifest['version'], cliHash, directHash })}`,
  );
  context.diagnostic(`Installed planner source lines 95-100:\n${patchCases}`);
});

/** Group constraints must be observed from the CLI, never inferred from intent alone. */
const dependencyGroups = ["plain", "fixed", "linked"] as const;

for (const group of dependencyGroups) {
  for (const dependencyKind of ["dependencies", "peerDependencies"] as const) {
    // The exact peer range isolates range spelling from toolchain-version behavior.
    for (const range of group === "plain" &&
    dependencyKind === "peerDependencies"
      ? ["^0.8.0", "0.8.0"]
      : ["^0.8.0"]) {
      await test(`G2 follows the real ${group} ${dependencyKind} ${range} minor-only plan`, async (context) => {
        await fixture("0.8.0", "minor", async (root) => {
          await mkdir(join(root, "packages/dependent"));
          await writeFile(
            join(root, "packages/dependent/package.json"),
            JSON.stringify({
              name: "dependent",
              version: "0.3.0",
              // Both ranges admit the current source but cannot absorb its 0.9.0 release.
              [dependencyKind]: { example: range },
            }),
          );
          const settings: unknown = JSON.parse(config);
          assert.ok(typeof settings === "object" && settings !== null);
          await writeFile(
            join(root, ".changeset/config.json"),
            JSON.stringify({
              ...settings,
              ...(group === "plain"
                ? {}
                : { [group]: [["example", "dependent"]] }),
            }),
          );
          // Read the actual CLI inputs back from disk so object construction cannot mask
          // an accidental runtime dependency edge or peer-policy override in the fixture.
          const manifestText = await readFile(
            join(root, "packages/dependent/package.json"),
            "utf8",
          );
          const configText = await readFile(
            join(root, ".changeset/config.json"),
            "utf8",
          );
          const persistedManifest: unknown = JSON.parse(manifestText);
          const persistedConfig: unknown = JSON.parse(configText);
          assert.ok(isRecord(persistedManifest) && isRecord(persistedConfig));
          assert.deepEqual(persistedManifest, {
            name: "dependent",
            version: "0.3.0",
            [dependencyKind]: { example: range },
          });
          assert.deepEqual(persistedManifest[dependencyKind], {
            example: range,
          });
          for (const edge of [
            "dependencies",
            "devDependencies",
            "optionalDependencies",
            "peerDependencies",
          ]) {
            if (edge !== dependencyKind) {
              assert.equal(
                Object.hasOwn(persistedManifest, edge),
                false,
                `Unexpected fallback edge: ${edge}`,
              );
            }
          }
          assert.deepEqual(
            persistedConfig['fixed'],
            group === "fixed" ? [["example", "dependent"]] : [],
          );
          assert.deepEqual(
            persistedConfig['linked'],
            group === "linked" ? [["example", "dependent"]] : [],
          );
          assert.ok(
            persistedConfig['onlyUpdatePeerDependentsWhenOutOfRange'] ===
              undefined ||
              persistedConfig['onlyUpdatePeerDependentsWhenOutOfRange'] === false,
          );
          const experimental =
            persistedConfig['___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH'];
          if (experimental !== undefined) {
            assert.ok(isRecord(experimental));
            assert.ok(
              experimental['onlyUpdatePeerDependentsWhenOutOfRange'] ===
                undefined ||
                experimental['onlyUpdatePeerDependentsWhenOutOfRange'] === false,
            );
          }
          context.diagnostic(
            `Persisted ${group} ${dependencyKind} ${range} inputs: ${JSON.stringify({ manifestText, configText })}`,
          );
          changeset(root, ["status", "--output=oracle.json"]);
          const plan: unknown = JSON.parse(
            await readFile(join(root, "oracle.json"), "utf8"),
          );
          assert.ok(
            typeof plan === "object" &&
              plan !== null &&
              "releases" in plan &&
              Array.isArray(plan.releases),
          );
          assert.equal(plan.releases.length, 2);
          const expected = new Map([
            ["example", "0.9.0"],
            ["dependent", group === "plain" ? "0.3.1" : "0.9.0"],
          ]);
          for (const entry of plan.releases) {
            const release: unknown = entry;
            assert.ok(
              typeof release === "object" &&
                release !== null &&
                "name" in release &&
                typeof release.name === "string" &&
                "newVersion" in release &&
                "type" in release &&
                "changesets" in release,
            );
            assert.ok(expected.has(release.name));
            assert.equal(release.newVersion, expected.get(release.name));
            assert.equal(
              release.type,
              release.name === "example" || group !== "plain"
                ? "minor"
                : "patch",
            );
            if (release.name === "dependent") {
              assert.deepEqual(
                release.changesets,
                [],
                "the dependent has no explicit release intent",
              );
            }
            expected.delete(release.name);
          }
          assert.equal(expected.size, 0);
          context.diagnostic(
            `${group} ${dependencyKind} ${range} CLI oracle: ${JSON.stringify(plan)}`,
          );
          check(root, "changesets", false);
          check(root, "versions", false);
          changeset(root, ["version"]);
          for (const [name, version] of [
            ["example", "0.9.0"],
            ["dependent", group === "plain" ? "0.3.1" : "0.9.0"],
          ]) {
            assert.ok(name);
            const manifest: unknown = JSON.parse(
              await readFile(
                join(root, "packages", name, "package.json"),
                "utf8",
              ),
            );
            assert.ok(
              typeof manifest === "object" &&
                manifest !== null &&
                "version" in manifest,
            );
            assert.equal(manifest.version, version);
          }
        });
      });
    }
  }
}

await test("G2 names a dependent reaching 1.0.0 through an explicit major intent", async (context) => {
  await fixture("0.8.0", "minor", async (root) => {
    await mkdir(join(root, "packages/dependent"));
    await writeFile(
      join(root, "packages/dependent/package.json"),
      JSON.stringify({
        name: "dependent",
        version: "0.3.0",
        peerDependencies: { example: "^0.8.0" },
      }),
    );
    // This is a distinct boundary case: the major is explicit, not dependency-inferred.
    await writeFile(
      join(root, ".changeset/change.md"),
      '---\n"example": minor\n"dependent": major\n---\nChange both contracts.\n',
    );
    changeset(root, ["status", "--output=oracle.json"]);
    const plan: unknown = JSON.parse(
      await readFile(join(root, "oracle.json"), "utf8"),
    );
    assert.ok(
      typeof plan === "object" &&
        plan !== null &&
        "releases" in plan &&
        Array.isArray(plan.releases),
    );
    assert.equal(plan.releases.length, 2);
    const releases: readonly unknown[] = plan.releases;
    const [source, dependent] = releases;
    assert.ok(
      typeof source === "object" &&
        source !== null &&
        "name" in source &&
        "newVersion" in source,
    );
    assert.equal(source.name, "example");
    assert.equal(source.newVersion, "0.9.0");
    assert.ok(
      typeof dependent === "object" &&
        dependent !== null &&
        "name" in dependent &&
        "newVersion" in dependent,
    );
    assert.equal(dependent.name, "dependent");
    assert.equal(dependent.newVersion, "1.0.0");
    context.diagnostic(`Explicit-major CLI oracle: ${JSON.stringify(plan)}`);
    check(root, "changesets", true);
    assert.match(
      check(root, "versions", true),
      /Projected version for dependent must have a valid 0\.x version; found 1\.0\.0/,
    );
  });
});

await test('G2 excludes disposable provenance while checking maintained packages', async () => {
  await fixture('0.8.0', undefined, async root => {
    await mkdir(join(root, 'scratch/unpacked'), {recursive: true});
    await writeFile(join(root, 'scratch/unpacked/package.json'), '{"name":"historical","version":"9.0.0"}');
    check(root, 'versions', false);
    await mkdir(join(root, 'maintained'), {recursive: true});
    await writeFile(join(root, 'maintained/package.json'), '{"name":"maintained","version":"1.0.0","private":true}');
    assert.match(check(root, 'versions', true), /maintained\/package.json/);
  });
});

await test('G2 still validates a maintained package named scratch', async () => {
  await fixture('0.8.0', undefined, async root => {
    await mkdir(join(root, 'packages/scratch'), {recursive: true});
    await writeFile(join(root, 'packages/scratch/package.json'), '{"name":"scratch","version":"1.0.0","private":true}');
    assert.match(check(root, 'versions', true), /packages\/scratch\/package.json/);
  });
});

await test('G2 inspects real inferred and explicit plans for private dependents', async () => {
  await fixture('0.8.0', 'minor', async root => {
    await mkdir(join(root, 'packages/dependent'));
    await writeFile(join(root, 'packages/dependent/package.json'), JSON.stringify({name: 'dependent', version: '0.3.0', private: true, dependencies: {example: '^0.8.0'}}));
    const settings: unknown = JSON.parse(config);
    assert.ok(isRecord(settings));
    await writeFile(join(root, '.changeset/config.json'), JSON.stringify({...settings, privatePackages: {version: true, tag: false}}));
    changeset(root, ['status', '--output=private-plan.json']);
    const plan: unknown = JSON.parse(await readFile(join(root, 'private-plan.json'), 'utf8'));
    assert.ok(isRecord(plan) && Array.isArray(plan['releases']));
    const releases: readonly unknown[] = plan['releases'];
    const dependent = releases.find(value => isRecord(value) && value['name'] === 'dependent');
    assert.ok(isRecord(dependent));
    assert.equal(dependent['newVersion'], '0.3.1');
    assert.deepEqual(dependent['changesets'], []);
    check(root, 'versions', false);
    await writeFile(join(root, '.changeset/major.md'), '---\n"dependent": major\n---\nChange the private contract.\n');
    changeset(root, ['status', '--output=private-major.json']);
    const majorPlan: unknown = JSON.parse(await readFile(join(root, 'private-major.json'), 'utf8'));
    assert.ok(isRecord(majorPlan) && Array.isArray(majorPlan['releases']));
    const majorReleases: readonly unknown[] = majorPlan['releases'];
    const majorDependent = majorReleases.find(value => isRecord(value) && value['name'] === 'dependent');
    assert.ok(isRecord(majorDependent));
    assert.equal(majorDependent['newVersion'], '1.0.0');
    assert.match(check(root, 'versions', true), /Projected version for dependent.*1\.0\.0/);
  });
});

/** Plugin release fixtures use the actual config, stamp and gate entrypoints. */
await test('plugin content needs an advanced version and consistent consumed manifests', async () => {
  await fixture('0.8.0', undefined, async root => {
    await mkdir(join(root, 'plugins/toolfab/skills'), { recursive: true });
    await writeFile(join(root, 'plugins/toolfab/aipm.config.ts'), await readFile('plugins/toolfab/aipm.config.ts'));
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.0"}\n');
    await writeFile(join(root, 'plugins/toolfab/skills/guide.md'), 'Original guidance.\n');
    await mkdir(join(root, 'plugins/toolfab/dist'), {recursive: true});
    await mkdir(join(root, 'plugins/toolfab/skills/scratch'), {recursive: true});
    await writeFile(join(root, 'plugins/toolfab/dist/runtime.js'), 'tracked runtime\n');
    await writeFile(join(root, 'plugins/toolfab/skills/scratch/SKILL.md'), 'tracked nested skill\n');
    for (const target of ['.claude-plugin', '.codex-plugin', '.cursor-plugin', '.plugin']) {
      await mkdir(join(root, 'plugins/toolfab', target));
      await writeFile(join(root, 'plugins/toolfab', target, 'plugin.json'), '{"name":"toolfab","version":"0.9.0"}\n');
    }
    const stamp = (): void => {
      const result = spawnSync(process.execPath, [resolve('scripts/build-plugin-version.ts')], {cwd: root, encoding: 'utf8'});
      assert.equal(result.status, 0, result.stdout + result.stderr);
    };
    git(root, ['add', '-f', 'plugins/toolfab/dist/runtime.js', 'plugins/toolfab/skills/scratch/SKILL.md']);
    stamp();
    const workspace: unknown = JSON.parse(await readFile('package.json', 'utf8'));
    assert.ok(isRecord(workspace) && isRecord(workspace['scripts']));
    const sourceScripts = workspace['scripts'];
    const scripts: Record<string, string> = {};
    for (const name of ['check:release', 'check:changesets', 'check:versions', 'check:plugin-version']) {
      const command = sourceScripts[name];
      assert.ok(typeof command === 'string');
      scripts[name] = command.replace('node scripts/check-release.ts', `node ${gate}`);
    }
    await writeFile(join(root, 'package.json'), JSON.stringify({name: 'fixture', version: '0.0.0', private: true, scripts}));
    await mkdir(join(root, 'node_modules'));
    await writeFile(join(root, '.gitignore'), 'node_modules/\ndist/\n');
    const wiredCheck = (fails: boolean): string => {
      const result = spawnSync('pnpm', ['check:release'], {cwd: root, encoding: 'utf8'});
      assert.ifError(result.error);
      const output = result.stdout + result.stderr;
      assert.equal(result.status === 0, !fails, output);
      return output;
    };
    git(root, ['add', '.']);
    git(root, ['add', '-f', 'plugins/toolfab/dist/runtime.js', 'plugins/toolfab/skills/scratch/SKILL.md']);
    git(root, ['commit', '-m', 'Plugin baseline']);
    const pluginBaseline = git(root, ['rev-parse', 'HEAD']).trim();
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    git(root, ['checkout', '-b', 'feature']);
    wiredCheck(false);
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.8.9"}\n');
    stamp();
    assert.match(wiredCheck(true), /plugin.*version/i);
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.1-beta.1"}\n');
    assert.match(wiredCheck(true), /stable 0\.x\.y/i);
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.0"}\n');
    stamp();
    wiredCheck(false);
    const shallow = join(root, 'checkout');
    git(root, ['clone', '--depth=1', '--no-local', `file://${root}`, shallow]);
    git(shallow, ['checkout', '--detach']);
    assert.match(check(shallow, 'plugin', true), /complete Git history/i);
    await rm(shallow, {recursive: true, force: true});
    await writeFile(join(root, 'plugins/toolfab/dist/runtime.js'), 'changed tracked runtime\n');
    assert.match(wiredCheck(true), /plugin.*version|digest/i);
    await writeFile(join(root, 'plugins/toolfab/dist/runtime.js'), 'tracked runtime\n');
    await rm(join(root, 'plugins/toolfab/skills/scratch/SKILL.md'));
    assert.match(wiredCheck(true), /plugin.*version|digest/i);
    await writeFile(join(root, 'plugins/toolfab/skills/scratch/SKILL.md'), 'tracked nested skill\n');
    wiredCheck(false);
    await writeFile(join(root, 'plugins/toolfab/skills/guide.md'), 'Changed guidance.\n');
    assert.match(wiredCheck(true), /plugin.*version|digest/i);
    assert.match(check(root, 'plugin', true), /plugin.*version|digest/i);
    stamp();
    assert.match(check(root, 'plugin', true), /plugin.*version|digest/i);
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.1"}\n');
    stamp();
    check(root, 'plugin', false);
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'First candidate']);
    await writeFile(join(root, 'plugins/toolfab/skills/guide.md'), 'Revised unreleased guidance.\n');
    stamp();
    wiredCheck(false);
    const configPath = join(root, 'plugins/toolfab/aipm.config.ts');
    const actualConfig = await readFile(configPath, 'utf8');
    assert.match(actualConfig, /version: identity\.version/);
    await writeFile(configPath, actualConfig.replace('version: identity.version', "version: '0.9.0'"));
    stamp();
    assert.match(wiredCheck(true), /resolved config version/i);
    await writeFile(configPath, actualConfig);
    stamp();
    await writeFile(join(root, 'plugins/toolfab/.plugin/plugin.json'), '{"name":"toolfab","version":"0.9.0"}\n');
    assert.match(wiredCheck(true), /manifest|version/i);
    stamp();
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Revise plugin candidate']);
    git(root, ['checkout', 'main']);
    git(root, ['merge', '--no-ff', 'feature', '-m', 'Accept plugin release']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    check(root, 'plugin', false);
    const accepted = git(root, ['rev-parse', 'HEAD']).trim();
    git(root, ['checkout', '-b', 'stale-feature', pluginBaseline]);
    git(root, ['update-ref', 'refs/heads/main', pluginBaseline]);
    assert.match(wiredCheck(true), /baseline|history/i);
    git(root, ['update-ref', 'refs/heads/main', accepted]);
    git(root, ['checkout', 'main']);
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.8.99"}\n');
    stamp();
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Downgrade plugin on main']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    assert.match(wiredCheck(true), /plugin.*version/i);
    git(root, ['reset', '--hard', accepted]);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    await writeFile(join(root, '.changeset/plugin-lifecycle.md'), '---\n"example": patch\n---\nVersion the package.\n');
    changeset(root, ['version']);
    wiredCheck(false);
    await writeFile(join(root, 'plugins/toolfab/skills/guide.md'), 'Unversioned on main.\n');
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Unversioned plugin content']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    assert.match(check(root, 'plugin', true), /plugin.*version|digest/i);
    stamp();
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Restamp without a version advance']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    assert.match(check(root, 'plugin', true), /plugin.*version|digest/i);
  });
});

/** A real build must not hide an unversioned source and generated-output change. */
await test('release pipeline rejects plugin changes after a real build', async () => {
  await mkdir('.tmp', {recursive: true});
  const root = await mkdtemp(resolve('.tmp/plugin-build-'));
  try {
    const archive = join(root, 'source.tar');
    git(process.cwd(), ['archive', '--output', archive, 'HEAD']);
    const extracted = spawnSync('tar', ['-xf', archive, '-C', root], {encoding: 'utf8'});
    assert.equal(extracted.status, 0, extracted.stderr);
    await rm(archive);
    // The archived HEAD may predate the candidate. The plugin embeds the CLI
    // build, so its stamped digest depends on both working-tree source sets.
    await rm(join(root, 'plugins/toolfab'), { recursive: true, force: true });
    await rm(join(root, 'packages/toolfab'), { recursive: true, force: true });
    const inputs = [
      'plugins/toolfab', 'packages/toolfab', 'package.json', 'pnpm-lock.yaml',
      'pnpm-workspace.yaml', 'tsconfig.json', 'scripts/check-release.ts',
      'scripts/plugin-version.ts', 'scripts/build-plugin-version.ts',
      'scripts/build-hooks.ts', 'scripts/build-session-hooks.ts',
    ];
    const files = git(process.cwd(), ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...inputs]).split('\0').filter(Boolean);
    const deleted = new Set(git(process.cwd(), ['ls-files', '-z', '--deleted', '--', ...inputs]).split('\0'));
    for (const file of new Set(files)) {
      if (deleted.has(file)) continue;
      await mkdir(dirname(join(root, file)), { recursive: true });
      await copyFile(file, join(root, file));
    }
    git(root, ['init', '-b', 'main']);
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Plugin build baseline']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    const run = (command: string, args: readonly string[], succeeds: boolean): string => {
      const result = spawnSync(command, args, {cwd: root, encoding: 'utf8'});
      assert.ifError(result.error);
      const output = result.stdout + result.stderr;
      assert.equal(result.status === 0, succeeds, output);
      return output;
    };
    run('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts', '--offline'], true);
    run('pnpm', ['build'], true);
    run('pnpm', ['check:release'], true);
    const hook = join(root, 'plugins/toolfab/scripts/toolfab-history.mjs');
    const before = await readFile(hook);
    run('pnpm', ['build'], true);
    assert.deepEqual(await readFile(hook), before);
    await writeFile(join(root, 'plugins/toolfab/src/toolfab-history.ts'), `${await readFile(join(root, 'plugins/toolfab/src/toolfab-history.ts'), 'utf8')}\nconsole.error('fixture');\n`);
    run('pnpm', ['build'], true);
    assert.notDeepEqual(await readFile(hook), before);
    assert.match(run('pnpm', ['check:release'], false), /plugin.*version|digest/i);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

/** The first governed mainline release must advance the preceding legacy host version. */
await test('first plugin record on main advances the legacy host version and permits a later repair', async () => {
  await mkdir('.tmp', {recursive: true});
  const root = await mkdtemp(resolve('.tmp/plugin-first-main-'));
  try {
    git(process.cwd(), ['clone', '--shared', '--no-checkout', process.cwd(), root]);
    git(root, ['checkout', '-B', 'main', '98a0c32b07f9cfcca542be96721ffbb1d93287c1']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    // The historical lockfile must match the overlaid manifest, and install under its
    // workspace settings, for the frozen install below.
    for (const file of ['package.json', 'packages/toolfab/package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'scripts/check-release.ts', 'scripts/plugin-version.ts', 'scripts/build-plugin-version.ts', 'plugins/toolfab/aipm.config.ts']) {
      await writeFile(join(root, file), await readFile(file));
    }
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.0"}\n');
    const skill = join(root, 'plugins/toolfab/skills/toolfab/SKILL.md');
    await writeFile(skill, `${await readFile(skill, 'utf8')}\nA changed shipped skill.\n`);
    const run = (command: string, args: readonly string[]): {status: number | null; output: string} => {
      const result = spawnSync(command, args, {cwd: root, encoding: 'utf8'});
      assert.ifError(result.error);
      return {status: result.status, output: result.stdout + result.stderr};
    };
    const install = run('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts', '--offline']);
    assert.equal(install.status, 0, install.output);
    const stamp = (): void => {
      const result = run('node', ['scripts/build-plugin-version.ts']);
      assert.equal(result.status, 0, result.output);
    };
    stamp();
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Introduce unchanged plugin version']);
    const candidate = git(root, ['rev-parse', 'HEAD']).trim();
    git(root, ['checkout', '--detach', candidate]);
    git(root, ['update-ref', 'refs/heads/main', '98a0c32b07f9cfcca542be96721ffbb1d93287c1']);
    const predecessor = run('pnpm', ['check:release']);
    assert.notEqual(predecessor.status, 0, predecessor.output);
    assert.match(predecessor.output, /version newer than 0\.9\.0/i);
    git(root, ['update-ref', 'refs/heads/main', candidate]);
    git(root, ['update-ref', 'refs/remotes/origin/main', candidate]);
    const directMain = run('pnpm', ['check:release']);
    assert.notEqual(directMain.status, 0, directMain.output);
    assert.match(directMain.output, /version newer than 0\.9\.0/i);
    git(root, ['checkout', 'main']);
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.1"}\n');
    stamp();
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Advance plugin version']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    const repaired = run('pnpm', ['check:release']);
    assert.equal(repaired.status, 0, repaired.output);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

/** A new plugin without any preceding host manifest has no legacy version to advance. */
await test('first plugin record without a legacy host manifest is valid on main', async () => {
  await fixture('0.8.0', undefined, async root => {
    await mkdir(join(root, 'plugins/toolfab'), {recursive: true});
    await writeFile(join(root, 'plugins/toolfab/aipm.config.ts'), await readFile('plugins/toolfab/aipm.config.ts'));
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.0"}\n');
    for (const target of ['.claude-plugin', '.codex-plugin', '.cursor-plugin', '.plugin']) {
      await mkdir(join(root, 'plugins/toolfab', target));
      await writeFile(join(root, 'plugins/toolfab', target, 'plugin.json'), '{"name":"toolfab","version":"0.9.0"}\n');
    }
    const stamped = spawnSync(process.execPath, [resolve('scripts/build-plugin-version.ts')], {cwd: root, encoding: 'utf8'});
    assert.equal(stamped.status, 0, stamped.stdout + stamped.stderr);
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Introduce new plugin']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    check(root, 'plugin', false);
  });
});

/** An initial record that advances the legacy version is valid on main. */
await test('first plugin record on main accepts an advanced version', async () => {
  await fixture('0.8.0', undefined, async root => {
    await mkdir(join(root, 'plugins/toolfab/.plugin'), {recursive: true});
    await writeFile(join(root, 'plugins/toolfab/.plugin/plugin.json'), '{"name":"toolfab","version":"0.9.0"}\n');
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Legacy plugin']);
    await writeFile(join(root, 'plugins/toolfab/aipm.config.ts'), await readFile('plugins/toolfab/aipm.config.ts'));
    await writeFile(join(root, 'plugins/toolfab/version.json'), '{"version":"0.9.1"}\n');
    for (const target of ['.claude-plugin', '.codex-plugin', '.cursor-plugin']) {
      await mkdir(join(root, 'plugins/toolfab', target));
      await writeFile(join(root, 'plugins/toolfab', target, 'plugin.json'), '{"name":"toolfab","version":"0.9.0"}\n');
    }
    const stamped = spawnSync(process.execPath, [resolve('scripts/build-plugin-version.ts')], {cwd: root, encoding: 'utf8'});
    assert.equal(stamped.status, 0, stamped.stdout + stamped.stderr);
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Govern plugin version']);
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    check(root, 'plugin', false);
  });
});
