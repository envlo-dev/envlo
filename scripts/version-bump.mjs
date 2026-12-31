/**
 * On a push to main, raise each package one patch or one minor.
 * A major step is left for a person: the version stays put and a GitHub issue is opened.
 *
 * Patch: the public surface is unchanged.
 * Minor: a route, export, or MCP tool was added, or a commit subject starts with feat.
 * Major: a route, export, or MCP tool was removed, or a commit is marked breaking.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

export function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(value).trim());
  if (!match) throw new Error(`Version ${value} is not major.minor.patch`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a, b) {
  const [aMaj, aMin, aPat] = parseVersion(a);
  const [bMaj, bMin, bPat] = parseVersion(b);
  if (aMaj !== bMaj) return bMaj - aMaj;
  if (aMin !== bMin) return bMin - aMin;
  return bPat - aPat;
}

export function isManualBump(previous, current) {
  if (!previous || !current) return false;
  try {
    return compareVersions(previous, current) > 0;
  } catch {
    return false;
  }
}

export function nextVersion(current, level) {
  const [major, minor, patch] = parseVersion(current);
  if (level === "major") return `${major + 1}.0.0`;
  if (level === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export function replaceVersion(jsonText, next) {
  if (!/"version":\s*"[^"]+"/.test(jsonText)) throw new Error("package.json has no version");
  return jsonText.replace(/"version":\s*"[^"]+"/, `"version": "${next}"`);
}

export function replaceConstant(source, name, next) {
  const pattern = new RegExp(`(export const ${name} = ")[^"]+(")`);
  if (!pattern.test(source)) throw new Error(`Missing ${name}`);
  return source.replace(pattern, `$1${next}$2`);
}

export function routeKeys(source) {
  const keys = new Set();
  for (const match of source.matchAll(/\.(get|post|put|patch|delete)\(\s*["'`](\/[^"'`]*)["'`]/g)) {
    keys.add(`${match[1].toUpperCase()} ${match[2]}`);
  }
  return keys;
}

export function exportNames(source) {
  const names = new Set();
  for (const match of source.matchAll(
    /export\s+(?:declare\s+)?(?:async\s+)?(?:function|const|class|type|interface|enum)\s+([A-Za-z0-9_]+)/g,
  )) {
    names.add(match[1]);
  }
  for (const block of source.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}/g)) {
    for (const part of block[1].split(",")) {
      const trimmed = part.trim().replace(/\/\*[\s\S]*?\*\//g, "").trim();
      if (!trimmed) continue;
      const named = /^(?:type\s+)?[A-Za-z0-9_]+(?:\s+as\s+([A-Za-z0-9_]+))?/.exec(trimmed);
      const plain = /^(?:type\s+)?([A-Za-z0-9_]+)/.exec(trimmed);
      if (named) names.add(named[1] || plain?.[1]);
    }
  }
  names.delete(undefined);
  return names;
}

export function toolNames(source) {
  const names = new Set();
  for (const match of source.matchAll(/registerTool\(\s*["'`]([^"'`]+)["'`]/g)) {
    names.add(match[1]);
  }
  return names;
}

export function decideLevel({ filesChanged, removed = [], added = [], messages = "" }) {
  if (!filesChanged) return null;
  const reasons = [];
  let level = "patch";
  if (removed.length > 0) {
    level = "major";
    reasons.push(`Removed ${removed.join(", ")}.`);
  }
  if (/BREAKING CHANGE/i.test(messages) || /^[a-zA-Z]+(\([^)\n]+\))?!:/m.test(messages)) {
    level = "major";
    reasons.push("A commit is marked as a breaking change.");
  }
  if (level !== "major" && added.length > 0) {
    level = "minor";
    reasons.push(`Added ${added.join(", ")}.`);
  }
  if (level !== "major" && /^feat(\([^)\n]+\))?:/m.test(messages)) {
    level = "minor";
    reasons.push("A commit is a feature.");
  }
  if (level === "patch") reasons.push("No new or removed public surface.");
  return { level, reasons };
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function readAt(rev, file) {
  try {
    return execFileSync("git", ["show", `${rev}:${file}`], { encoding: "utf8" });
  } catch {
    return "";
  }
}

function listFiles(rev, prefix) {
  if (!prefix?.endsWith("/")) return [];
  try {
    return git(["ls-tree", "-r", "--name-only", rev, prefix])
      .split("\n")
      .filter((file) => file.endsWith(".ts"));
  } catch {
    return [];
  }
}

function matches(file, prefix) {
  return prefix.endsWith("/") ? file.startsWith(prefix) : file === prefix;
}

function surfaceNames(rev, pkg) {
  const names = new Set();
  if (pkg.surface === "routes") {
    for (const file of listFiles(rev, "apps/api/src/")) {
      for (const key of routeKeys(readAt(rev, file))) names.add(key);
    }
  }
  if (pkg.surface === "exports" && pkg.exportFile) {
    for (const name of exportNames(readAt(rev, pkg.exportFile))) names.add(name);
  }
  if (pkg.surface === "tools") {
    for (const file of listFiles(rev, pkg.paths.find((path) => path.endsWith("/")))) {
      for (const name of toolNames(readAt(rev, file))) names.add(name);
    }
  }
  return names;
}

function changedNames(before, after) {
  const removed = [...before].filter((name) => !after.has(name)).sort();
  const added = [...after].filter((name) => !before.has(name)).sort();
  return { removed, added };
}

function setOutput(name, value) {
  if (!process.env.GITHUB_OUTPUT) return;
  execFileSync("sh", ["-c", 'printf "%s=%s\n" "$1" "$2" >> "$GITHUB_OUTPUT"', "sh", name, value]);
}

function openMajorIssue({ repo, title, body }) {
  if (process.env.DRY_RUN === "1" || !process.env.GH_TOKEN || !repo) {
    console.log(`Major version notice:\n${title}\n${body}`);
    return;
  }
  const existing = execFileSync(
    "gh",
    ["issue", "list", "--repo", repo, "--state", "open", "--limit", "50", "--json", "number,title"],
    { encoding: "utf8" },
  );
  const found = JSON.parse(existing).find((issue) => issue.title === title);
  if (found) {
    execFileSync("gh", ["issue", "comment", String(found.number), "--repo", repo, "--body", body], {
      stdio: "inherit",
    });
    return;
  }
  execFileSync("gh", ["issue", "create", "--repo", repo, "--title", title, "--body", body], {
    stdio: "inherit",
  });
}

const APP = {
  packages: [
    {
      id: "core",
      name: "@envlo/core",
      versionFile: "packages/core/package.json",
      constantFile: "packages/core/src/index.ts",
      constantName: "ENVLO_CORE_VERSION",
      paths: ["packages/core/"],
      surface: "exports",
      exportFile: "packages/core/src/index.ts",
    },
    {
      id: "mcp",
      name: "@envlo/mcp",
      versionFile: "packages/mcp/package.json",
      constantFile: "packages/mcp/src/banner.ts",
      constantName: "ENVLO_MCP_VERSION",
      paths: ["packages/mcp/"],
      surface: "tools",
    },
  ],
  outputs() {
    return {};
  },
};

function resolveBefore(before) {
  if (before && !/^0+$/.test(before)) {
    try {
      git(["cat-file", "-e", `${before}^{commit}`]);
      return before;
    } catch {
      // The previous commit is not in this clone.
    }
  }
  return git(["rev-parse", "HEAD^"]);
}

function versionAt(rev, file) {
  const raw = readAt(rev, file);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.version === "string" ? parsed.version : null;
  } catch {
    return null;
  }
}

export function run(config = APP) {
  const after = process.env.VERSION_AFTER || "HEAD";
  const before = resolveBefore(process.env.VERSION_BEFORE || "");
  const files = git(["diff", "--name-only", before, after]).split("\n").filter(Boolean);
  const messages = git(["log", "--format=%B", `${before}..${after}`]);
  const repo = process.env.GITHUB_REPOSITORY || "";
  const sha = process.env.GITHUB_SHA || after;
  const written = [];
  const writtenFiles = [];
  const toPublish = [];
  const notes = [];
  const dryRun = process.env.DRY_RUN === "1";

  for (const pkg of config.packages) {
    const json = JSON.parse(readFileSync(pkg.versionFile, "utf8"));
    const current = json.version;
    const previous = versionAt(before, pkg.versionFile);
    if (isManualBump(previous, current)) {
      toPublish.push(pkg.name);
      notes.push(`${pkg.name} ${previous} → ${current}`, "Manual version bump; publishing as-is.");
      continue;
    }

    const touched = files.some((file) => pkg.paths.some((prefix) => matches(file, prefix)));
    const beforeNames = surfaceNames(before, pkg);
    const afterNames = surfaceNames(after, pkg);
    const { removed, added } = changedNames(beforeNames, afterNames);
    const decision = decideLevel({ filesChanged: touched, removed, added, messages });
    if (!decision) continue;

    const upcoming = nextVersion(current, decision.level);
    if (decision.level === "major") {
      const title = `Major version needed: ${pkg.name} ${current} → ${upcoming}`;
      const body = [
        `Push ${sha} would move ${pkg.name} from ${current} to ${upcoming}.`,
        `The version is still ${current}.`,
        "",
        ...decision.reasons,
        "",
        `Update ${pkg.versionFile} when ${upcoming} should be the released version.`,
      ].join("\n");
      try {
        openMajorIssue({ repo, title, body });
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
      }
      continue;
    }

    const next = upcoming;
    if (!dryRun) {
      writeFileSync(pkg.versionFile, replaceVersion(readFileSync(pkg.versionFile, "utf8"), next));
      writtenFiles.push(pkg.versionFile);
      for (const extra of pkg.also ?? []) {
        writeFileSync(extra, replaceVersion(readFileSync(extra, "utf8"), next));
        writtenFiles.push(extra);
      }
      if (pkg.constantFile && pkg.constantName) {
        writeFileSync(
          pkg.constantFile,
          replaceConstant(readFileSync(pkg.constantFile, "utf8"), pkg.constantName, next),
        );
        writtenFiles.push(pkg.constantFile);
      }
    }
    written.push(`${pkg.name} ${current} → ${next}`);
    toPublish.push(pkg.name);
    notes.push(`${pkg.name} ${current} → ${next}`, ...decision.reasons);
  }

  const bumped = toPublish.length > 0;
  if (dryRun) {
    console.log(notes.join("\n") || "No version change.");
  } else if (written.length > 0) {
    execFileSync("git", ["add", ...writtenFiles]);
    const message = `chore: bump version\n\n${written.join("\n")}\n`;
    execFileSync(
      "git",
      [
        "-c",
        "user.name=github-actions[bot]",
        "-c",
        "user.email=41898282+github-actions[bot]@users.noreply.github.com",
        "commit",
        "-m",
        message,
      ],
      { stdio: "inherit" },
    );
    openVersionPullRequest(message);
  } else {
    console.log(notes.join("\n") || "No version change.");
  }

  const outputs = config.outputs(files, bumped);
  for (const [name, value] of Object.entries(outputs)) setOutput(name, value);
  setOutput("bumped", bumped ? "true" : "false");
  setOutput("packages", toPublish.join(","));
  return { notes, outputs, bumped };
}

/**
 * main rejects direct pushes, so the bump lands through a pull request.
 * Publishing still happens in this workflow from the bumped files.
 */
function openVersionPullRequest(message) {
  const sha = (process.env.GITHUB_SHA || git(["rev-parse", "HEAD"])).slice(0, 12);
  const branch = `chore/bump-version-${sha}`;
  execFileSync("git", ["checkout", "-b", branch], { stdio: "inherit" });
  execFileSync("git", ["push", "-u", "origin", "HEAD"], { stdio: "inherit" });
  const repo = process.env.GITHUB_REPOSITORY;
  if (!process.env.GH_TOKEN || !repo) {
    console.log(`Pushed ${branch}. Open a pull request into main.`);
    return;
  }
  const body = [
    message.trim(),
    "",
    "Merging this records the versions. This workflow publishes the packages from the same run.",
  ].join("\n");
  execFileSync(
    "gh",
    [
      "pr",
      "create",
      "--repo",
      repo,
      "--base",
      "main",
      "--head",
      branch,
      "--title",
      "chore: bump version",
      "--body",
      body,
    ],
    { stdio: "inherit" },
  );
}

function isDirectRun() {
  const entry = process.argv[1];
  return Boolean(entry && import.meta.url.endsWith(entry.split("/").pop()));
}

if (isDirectRun() && process.argv[1].endsWith("version-bump.mjs")) {
  run();
}
