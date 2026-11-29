import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const files = execFileSync("git", ["ls-files", "-z", "--", "index.html", "app.js",
  "manifest.json", "service-worker.js", "assets", "css", "data", "src"],
  { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 }).split("\0").filter(Boolean);

await rm("dist", { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
for (const file of files) {
  const target = join("dist", file);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(file, target);
}
const manifestPath = "dist/manifest.json";
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
manifest.start_url = "./";
manifest.scope = "./";
await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

const indexPath = "dist/index.html";
const index = (await readFile(indexPath, "utf8")).replaceAll("\r\n", "\n");
const inlineHashes = [...index.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attributes]) => !/\bsrc\s*=/i.test(attributes))
  .map(([, , script]) => "'sha256-" + createHash("sha256").update(script).digest("base64") + "'");
const policy = ["script-src 'self' " + inlineHashes.join(" "), "base-uri 'none'",
  "object-src 'none'", "frame-src 'none'"].join("; ");
await writeFile(indexPath, index.replace("<head>", `<head>\n  <meta http-equiv="Content-Security-Policy" content="${policy}">`));

const serviceWorkerPath = "dist/service-worker.js";
const serviceWorker = await readFile(serviceWorkerPath, "utf8");
await writeFile(serviceWorkerPath, 'const PRIVATE_ACCESS = true;\n' + serviceWorker);
console.log(`SprachHero: ${files.length} versionierte App-Dateien vorbereitet.`);
