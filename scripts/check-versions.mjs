import { readFileSync } from "node:fs";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

function readCargoVersion(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const match = source.match(/^version\s*=\s*"([^"]+)"/m);
  if (!match) {
    throw new Error(`Could not read package version from ${path}`);
  }
  return match[1];
}

const versions = {
  "package.json": readJson("../package.json").version,
  "apps/pos-client/package.json": readJson("../apps/pos-client/package.json").version,
  "apps/pos-client/src-tauri/Cargo.toml": readCargoVersion(
    "../apps/pos-client/src-tauri/Cargo.toml",
  ),
  "apps/pos-client/src-tauri/tauri.conf.json": readJson(
    "../apps/pos-client/src-tauri/tauri.conf.json",
  ).version,
};

const unique = new Set(Object.values(versions));
if (unique.size !== 1) {
  console.error("Version mismatch:");
  for (const [file, version] of Object.entries(versions)) {
    console.error(`  ${file}: ${version}`);
  }
  process.exit(1);
}

console.log(`Versions match: ${unique.values().next().value}`);
