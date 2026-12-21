import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { VERSION: version, RUNNER_TEMP: temp } = process.env;
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const read = (file) => readFileSync(file, "utf8");
const previous = "v" + JSON.parse(read("package.json")).version;
const log = read("CHANGELOG.md");
const pending = /^## Unreleased\s*$/m;
const heading =
  "## " + version + " (" + new Date().toISOString().slice(0, 10) + ")";
const range = git("tag", "--list", previous) ? previous + "..HEAD" : "HEAD";
const changes = git("log", "--first-parent", "--format=- %s (%h)", range);
const updated = pending.test(log)
  ? log.replace(pending, heading + "\n")
  : log.replace(
      /^# Changelog\n/,
      () => "# Changelog\n\n" + heading + "\n\n" + changes + "\n",
    );
const notes = updated.split(heading)[1]?.split(/^## /m)[0].trim();
if (!notes) throw Error("No changelog entries for this release");
execFileSync("npm", [
  "version",
  version,
  "--no-git-tag-version",
  "--ignore-scripts",
]);
for (const file of ["package.json", "package-lock.json"]) {
  const data = JSON.parse(read(file));
  if (
    data.version !== version ||
    (data.packages && data.packages[""].version !== version)
  )
    throw Error("Unexpected version in " + file);
}
writeFileSync("CHANGELOG.md", updated);
writeFileSync(join(temp, "notes.md"), notes + "\n");
