import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(appRoot, "..", "..");
const targetDir = path.join(appRoot, "public", "wasm");

const WASM_FILES = [
  {
    pkgPath: "@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm",
    outName: "squoosh_oxipng_bg.wasm",
  },
  {
    pkgPath: "@jsquash/webp/codec/enc/webp_enc.wasm",
    outName: "webp_enc.wasm",
  },
];

function resolveSourceFile(relPath) {
  const candidates = [
    path.join(appRoot, "node_modules", relPath),
    path.join(repoRoot, "node_modules", relPath),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

fs.mkdirSync(targetDir, { recursive: true });

for (const { pkgPath, outName } of WASM_FILES) {
  const src = resolveSourceFile(pkgPath);
  if (!src) {
    throw new Error(
      `[sync-wasm] Could not locate ${pkgPath}. Run npm install in the monorepo root first.`
    );
  }
  const dest = path.join(targetDir, outName);
  const srcStat = fs.statSync(src);
  if (
    fs.existsSync(dest) &&
    fs.statSync(dest).size === srcStat.size &&
    fs.readFileSync(dest).equals(fs.readFileSync(src))
  ) {
    continue;
  }
  fs.copyFileSync(src, dest);
  console.log(`[sync-wasm] Copied ${outName} (${srcStat.size} bytes)`);
}
