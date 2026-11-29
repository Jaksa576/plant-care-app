import { readdirSync } from "node:fs";

const migrations = new URL("../supabase/migrations/", import.meta.url);
const versions = new Map();

for (const filename of readdirSync(migrations).sort()) {
  if (!filename.endsWith(".sql")) continue;

  const version = /^(\d{8}|\d{14})_.+\.sql$/.exec(filename)?.[1];
  if (!version) throw new Error(`Invalid migration filename: ${filename}`);

  const previous = versions.get(version);
  if (previous) {
    throw new Error(`Duplicate Supabase migration version ${version}: ${previous}, ${filename}`);
  }

  versions.set(version, filename);
}

if (!versions.size) throw new Error("No Supabase migrations found");
console.log(`Verified ${versions.size} unique Supabase migration versions.`);
