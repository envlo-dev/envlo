import assert from "node:assert/strict";
import test from "node:test";
import {
  decideLevel,
  exportNames,
  isManualBump,
  nextVersion,
  replaceConstant,
  replaceVersion,
  routeKeys,
  toolNames,
} from "./version-bump.mjs";

test("patch, minor, and major versions", () => {
  assert.equal(nextVersion("0.1.0", "patch"), "0.1.1");
  assert.equal(nextVersion("0.1.4", "minor"), "0.2.0");
  assert.equal(nextVersion("1.0.0", "major"), "2.0.0");
});

test("replaces only the package version and the version constant", () => {
  const json = replaceVersion(`{\n  "name": "app",\n  "version": "0.1.0"\n}\n`, "0.1.1");
  assert.match(json, /"version": "0.1.1"/);
  const source = replaceConstant(
    `export const ENVLO_CORE_VERSION = "1.0.0" as const;\n`,
    "ENVLO_CORE_VERSION",
    "1.0.1",
  );
  assert.equal(source, `export const ENVLO_CORE_VERSION = "1.0.1" as const;\n`);
});

test("reads routes, exports, and tools", () => {
  assert.deepEqual([...routeKeys(`router.post("/v1/agent/keys", handler)\n`)], ["POST /v1/agent/keys"]);
  const names = exportNames(`export const ENVLO_CORE_VERSION = "1.0.0";\nexport { ingestRawMime, type Parsed };\n`);
  assert.equal(names.has("ENVLO_CORE_VERSION"), true);
  assert.equal(names.has("ingestRawMime"), true);
  assert.equal(names.has("Parsed"), true);
  assert.deepEqual([...toolNames(`server.registerTool(\n  "setup",\n`)], ["setup"]);
});

test("an added route is a minor bump", () => {
  const decision = decideLevel({
    filesChanged: true,
    added: ["POST /v1/agent/users"],
    messages: "Add a user endpoint.",
  });
  assert.equal(decision.level, "minor");
});

test("a removed route is a major bump and is not applied automatically", () => {
  const decision = decideLevel({
    filesChanged: true,
    removed: ["POST /v1/agent/setup"],
    added: ["POST /v1/agent/users"],
    messages: "Split the agent APIs.",
  });
  assert.equal(decision.level, "major");
  assert.equal(nextVersion("1.0.0", decision.level), "2.0.0");
});

test("a feature commit is a minor bump", () => {
  const decision = decideLevel({
    filesChanged: true,
    messages: "feat: show the claim window",
  });
  assert.equal(decision.level, "minor");
});

test("an unchanged surface is a patch", () => {
  const decision = decideLevel({
    filesChanged: true,
    messages: "Fix the claim copy.",
  });
  assert.equal(decision.level, "patch");
});

test("a breaking commit is a major bump", () => {
  const decision = decideLevel({
    filesChanged: true,
    messages: "feat!: drop the setup endpoint\n\nBREAKING CHANGE: setup is gone",
  });
  assert.equal(decision.level, "major");
});

test("files outside the package do not bump it", () => {
  assert.equal(decideLevel({ filesChanged: false, messages: "feat: docs" }), null);
});

test("detects a manual version bump so it publishes without double-bumping", () => {
  assert.equal(isManualBump("1.0.1", "2.0.0"), true);
  assert.equal(isManualBump("1.0.1", "1.1.0"), true);
  assert.equal(isManualBump("1.0.1", "1.0.1"), false);
  assert.equal(isManualBump("2.0.0", "1.0.1"), false);
  assert.equal(isManualBump(null, "2.0.0"), false);
});
