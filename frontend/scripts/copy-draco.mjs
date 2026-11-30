// Draco çözücüsünü node_modules'tan public/draco'ya kopyalar (çevrimdışı; CDN yok).
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "three", "examples", "jsm", "libs", "draco", "gltf");
const dst = join(root, "public", "draco");
if (!existsSync(src)) {
  console.warn("[copy-draco] three bulunamadı, atlanıyor");
  process.exit(0);
}
mkdirSync(dst, { recursive: true });
cpSync(src, dst, { recursive: true });
console.log("[copy-draco] public/draco hazır");
