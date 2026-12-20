import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

// The scraper and the site deploy independently. Include catalog and identity rules as well as the wire format.
export function coreVersion() {
  const hash = createHash("sha256");
  for (const file of readdirSync("src/data", { recursive: true, encoding: "utf8" }).sort()) {
    if (file.endsWith(".ts") && !file.endsWith(".test.ts")) hash.update(file).update(readFileSync("src/data/" + file));
  }
  return hash.digest("hex").slice(0, 16);
}
