import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

sharp.cache(false);

const DEFAULT_ROOT = path.resolve(__dirname_compat(), "..");

function __dirname_compat() {
  return path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
}

export const EXCLUDED_BASENAMES = new Set([
  "og.png",
  "icon.png",
  "apple-icon.png",
  "favicon.png",
  "opengraph-image.png",
  "twitter-image.png",
]);

export const RASTER_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif"]);
export const VIDEO_EXTS = new Set([".mp4", ".mov", ".avi", ".mkv"]);
export const TARGET_CODE_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
  ".json",
  ".md",
  ".mdx",
  ".html",
  ".xml",
]);

const SKIP_TEXT_DIRS = new Set([
  "node_modules",
  "out",
  ".turbo",
  ".git",
  "dist",
  "build",
  "android",
  "ios",
  "models",
]);

const SKIP_TEXT_FILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "optimize-media.mjs",
  "optimize-media.test.mjs",
]);

const TEMP_FILE_RE = /\.opt-tmp-\d+-[a-z0-9]+\.(?:webp|webm)$/i;

const MEDIA_REF_RE =
  /(https?:\/\/[^\s"'`)<>]+|file:\/\/[^\s"'`)<>]+)|(?<=^|[\s"'`(,=>:}]|\\n)(\/[a-zA-Z0-9._/%()+-]+\.(png|jpe?g|gif|mp4|mov|avi|mkv))(?=[?#"'`)\s,|<\\]|$)/gi;

const DYNAMIC_TEMPLATE_RE =
  /`([^`\n]*\$\{[^}\n]+\}[^`\n]*\.(?:png|jpe?g|gif|mp4|mov|avi|mkv))`/gi;

let tempCounter = 0;

function makeTempPath(targetPath) {
  const ext = path.extname(targetPath);
  const base = path.basename(targetPath, ext);
  const suffix = `${process.pid}-${(tempCounter++).toString(36)}`;
  return path.join(path.dirname(targetPath), `${base}.opt-tmp-${suffix}${ext}`);
}

function toPosixWebPath(rootDir, filePath) {
  const rel = path.relative(rootDir, filePath).replace(/\\/g, "/");
  return rel.startsWith("/") ? rel : `/${rel}`;
}

function safeDecodeURIComponent(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

async function hashFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function discoverPublicRoots(root) {
  const roots = [];
  const rootPublic = path.join(root, "public");
  if (fs.existsSync(rootPublic)) {
    roots.push({ appName: null, dir: rootPublic });
  }

  const appsDir = path.join(root, "apps");
  if (fs.existsSync(appsDir)) {
    for (const ent of fs.readdirSync(appsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const appPublic = path.join(appsDir, ent.name, "public");
      if (fs.existsSync(appPublic)) {
        roots.push({ appName: ent.name, dir: appPublic });
      }
    }
  }

  return roots;
}

function scanPublicAssets(roots, recompressWebpMinBytes) {
  const imageTasks = [];
  const recompressTasks = [];
  const videoTasks = [];
  const existingWebTargets = new Set();
  const appWebPaths = new Map();
  const rootWebPaths = new Set();
  const allWebPaths = new Set();
  const skipped = { metadataIcons: 0, models: 0 };

  function registerWebPath(appName, webPath) {
    allWebPaths.add(webPath);
    if (appName) {
      if (!appWebPaths.has(appName)) appWebPaths.set(appName, new Set());
      appWebPaths.get(appName).add(webPath);
    } else {
      rootWebPaths.add(webPath);
    }
  }

  const pendingWebpByTarget = new Set();
  const candidateLargeWebps = [];

  for (const { appName, dir: publicRoot } of roots) {
    function walk(currentDir) {
      for (const ent of fs.readdirSync(currentDir, { withFileTypes: true })) {
        const fullPath = path.join(currentDir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name.toLowerCase() === "models") {
            skipped.models++;
            continue;
          }
          walk(fullPath);
          continue;
        }
        if (!ent.isFile()) continue;
        if (TEMP_FILE_RE.test(ent.name)) continue;

        const lowerName = ent.name.toLowerCase();
        if (EXCLUDED_BASENAMES.has(lowerName)) {
          skipped.metadataIcons++;
          continue;
        }

        const ext = path.extname(lowerName);
        if (RASTER_IMAGE_EXTS.has(ext)) {
          const targetPath = fullPath.slice(0, -ext.length) + ".webp";
          const webPath = toPosixWebPath(publicRoot, targetPath);
          registerWebPath(appName, webPath);
          pendingWebpByTarget.add(targetPath);
          imageTasks.push({
            kind: "convert-image",
            appName,
            srcPath: fullPath,
            targetPath,
            srcExt: ext,
            sizeBytes: fs.statSync(fullPath).size,
          });
        } else if (VIDEO_EXTS.has(ext)) {
          const targetPath = fullPath.slice(0, -ext.length) + ".webm";
          const webPath = toPosixWebPath(publicRoot, targetPath);
          registerWebPath(appName, webPath);
          videoTasks.push({
            kind: "convert-video",
            appName,
            srcPath: fullPath,
            targetPath,
            srcExt: ext,
            sizeBytes: fs.statSync(fullPath).size,
          });
        } else if (ext === ".webp") {
          const webPath = toPosixWebPath(publicRoot, fullPath);
          registerWebPath(appName, webPath);
          existingWebTargets.add(fullPath);
          const sizeBytes = fs.statSync(fullPath).size;
          if (sizeBytes > recompressWebpMinBytes) {
            candidateLargeWebps.push({
              kind: "recompress-webp",
              appName,
              srcPath: fullPath,
              targetPath: fullPath,
              srcExt: ".webp",
              sizeBytes,
            });
          }
        } else if (ext === ".webm") {
          const webPath = toPosixWebPath(publicRoot, fullPath);
          registerWebPath(appName, webPath);
          existingWebTargets.add(fullPath);
        }
      }
    }

    walk(publicRoot);
  }

  for (const task of candidateLargeWebps) {
    if (!pendingWebpByTarget.has(task.targetPath)) {
      recompressTasks.push(task);
    }
  }

  return {
    imageTasks,
    recompressTasks,
    videoTasks,
    appWebPaths,
    rootWebPaths,
    allWebPaths,
    skipped,
  };
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  const results = new Array(items.length);
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current], current);
    }
  });
  await Promise.all(runners);
  return results;
}

function createTargetLock() {
  const chains = new Map();
  return async function withTargetLock(targetPath, fn) {
    const prev = chains.get(targetPath) || Promise.resolve();
    let release;
    const next = new Promise((res) => {
      release = res;
    });
    const tail = prev.then(() => next);
    chains.set(targetPath, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (chains.get(targetPath) === tail) {
        chains.delete(targetPath);
      }
    }
  };
}

async function encodeImageToWebp(srcPath, tempPath, recompressWebpMinBytes, isExistingWebp = false) {
  const inputBuffer = await fs.promises.readFile(srcPath);
  const metadata = await sharp(inputBuffer, {
    animated: true,
    limitInputPixels: false,
  }).metadata();

  const width = metadata.width || 0;
  const pages = metadata.pages || 1;
  const isAnimated = pages > 1;
  const pageHeight =
    metadata.pageHeight ??
    (isAnimated && metadata.height
      ? Math.round(metadata.height / pages)
      : metadata.height || 0);

  const isSmallSprite =
    !isExistingWebp && width > 0 && pageHeight > 0 && width <= 128 && pageHeight <= 128;

  let pipeline = sharp(inputBuffer, {
    animated: isAnimated,
    limitInputPixels: false,
  });

  if (isSmallSprite) {
    await pipeline.webp({ lossless: true, effort: 4 }).toFile(tempPath);
    if (isAnimated) {
      const stat = await fs.promises.stat(tempPath);
      if (stat.size > recompressWebpMinBytes) {
        await sharp(inputBuffer, {
          animated: true,
          limitInputPixels: false,
        })
          .webp({ quality: 82, effort: 4 })
          .toFile(tempPath);
        return { preset: "lossy-q82" };
      }
    }
    return { preset: "lossless" };
  }

  if (width > 1920 || pageHeight > 1920) {
    pipeline = pipeline.resize({
      width: 1920,
      height: 1920,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  await pipeline.webp({ quality: 82, effort: 4 }).toFile(tempPath);
  return { preset: "lossy-q82" };
}

function verifyFfmpegAvailable(ffmpegBin) {
  const probe = spawnSync(ffmpegBin, ["-version"], {
    encoding: "utf8",
    shell: false,
  });
  if (probe.error || probe.status !== 0) {
    const detail = probe.error ? probe.error.message : `exit code ${probe.status}`;
    throw new Error(
      `[optimize:media] ffmpeg ('${ffmpegBin}') with libvpx-vp9 and libopus is required to convert pending video files (${detail}).`
    );
  }
}

async function encodeVideoToWebm(ffmpegBin, srcPath, tempPath) {
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    srcPath,
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-vf",
    "scale='min(1920,trunc(iw/2)*2)':-2",
    "-c:v",
    "libvpx-vp9",
    "-crf",
    "32",
    "-b:v",
    "0",
    "-deadline",
    "good",
    "-cpu-used",
    "4",
    "-row-mt",
    "1",
    "-tile-columns",
    "2",
    "-frame-parallel",
    "1",
    "-c:a",
    "libopus",
    "-b:a",
    "96k",
    tempPath,
  ];

  await new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { shell: false });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim() || "unknown error"}`));
      }
    });
  });
}

async function replaceFileSafely(tempPath, targetPath) {
  const stat = await fs.promises.stat(tempPath);
  if (!stat.isFile() || stat.size <= 0) {
    throw new Error(`Converted output is empty: ${tempPath}`);
  }
  await fs.promises.rename(tempPath, targetPath);
  const finalStat = await fs.promises.stat(targetPath);
  if (!finalStat.isFile() || finalStat.size <= 0) {
    throw new Error(`Final output verification failed: ${targetPath}`);
  }
  return finalStat.size;
}

function collectTextFiles(root) {
  const files = [];
  for (const top of ["apps", "packages", "docs"]) {
    const topDir = path.join(root, top);
    if (!fs.existsSync(topDir)) continue;

    function walk(dir) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.isDirectory()) {
          if (SKIP_TEXT_DIRS.has(ent.name) || ent.name.startsWith(".next")) {
            continue;
          }
          walk(path.join(dir, ent.name));
          continue;
        }
        if (!ent.isFile()) continue;
        if (SKIP_TEXT_FILES.has(ent.name)) continue;
        const ext = path.extname(ent.name).toLowerCase();
        if (!TARGET_CODE_EXTS.has(ext)) continue;
        files.push(path.join(dir, ent.name));
      }
    }

    walk(topDir);
  }
  return files;
}

function rewriteMediaReferences(root, pathSets, dryRun) {
  const { appWebPaths, rootWebPaths, allWebPaths } = pathSets;
  const textFiles = collectTextFiles(root);
  const unmappedSet = new Set();
  const dynamicTemplatesSet = new Set();
  let filesModified = 0;
  let totalReplacements = 0;

  for (const filePath of textFiles) {
    const rel = path.relative(root, filePath).replace(/\\/g, "/");
    const appMatch = rel.match(/^apps\/([^/]+)\//);
    const appName = appMatch ? appMatch[1] : null;
    const appSet = appName ? appWebPaths.get(appName) : null;

    const original = fs.readFileSync(filePath, "utf8");
    let fileReplacements = 0;

    for (const m of original.matchAll(DYNAMIC_TEMPLATE_RE)) {
      const inner = m[1];
      if (/^(https?:|file:)/i.test(inner) || inner.includes("/models/")) continue;
      dynamicTemplatesSet.add(`${rel}: \`${inner}\``);
    }

    const updated = original.replace(MEDIA_REF_RE, (fullMatch, externalUrl, rawLocalPath, ext) => {
      if (externalUrl) return fullMatch;

      const decodedPath = safeDecodeURIComponent(rawLocalPath);
      const lowerBase = path.posix.basename(decodedPath).toLowerCase();
      if (EXCLUDED_BASENAMES.has(lowerBase) || decodedPath.includes("/models/")) {
        return fullMatch;
      }

      const lowerExt = `.${ext.toLowerCase()}`;
      const newExt = VIDEO_EXTS.has(lowerExt) ? ".webm" : ".webp";
      const candidateRaw = rawLocalPath.slice(0, -(ext.length + 1)) + newExt;
      const candidateDecoded = safeDecodeURIComponent(candidateRaw);

      let resolved = false;
      if (appName) {
        resolved = Boolean(
          appSet?.has(candidateDecoded) ||
            (appName === "docs" && allWebPaths.has(candidateDecoded))
        );
      } else {
        resolved = allWebPaths.has(candidateDecoded);
      }

      if (resolved) {
        fileReplacements++;
        return candidateRaw;
      }

      unmappedSet.add(rawLocalPath);
      return fullMatch;
    });

    if (updated !== original && fileReplacements > 0) {
      filesModified++;
      totalReplacements += fileReplacements;
      if (!dryRun) {
        fs.writeFileSync(filePath, updated, "utf8");
      }
    }
  }

  return {
    textFilesScanned: textFiles.length,
    filesModified,
    totalReplacements,
    unmappedRefs: Array.from(unmappedSet).sort(),
    dynamicTemplates: Array.from(dynamicTemplatesSet).sort(),
  };
}

function formatMB(bytes) {
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

export async function optimizeMedia(options = {}) {
  const root = path.resolve(options.root || DEFAULT_ROOT);
  const dryRun = Boolean(options.dryRun);
  const ffmpegBin = options.ffmpegBin || "ffmpeg";
  const recompressWebpMinBytes =
    options.recompressWebpMinBytes ?? 1024 * 1024;
  const imageConcurrency =
    options.imageConcurrency ?? Math.min(os.cpus().length || 4, 8);
  const videoConcurrency = options.videoConcurrency ?? 2;
  const logger = options.logger || console;

  const publicRoots = discoverPublicRoots(root);
  const scan = scanPublicAssets(publicRoots, recompressWebpMinBytes);
  const {
    imageTasks,
    recompressTasks,
    videoTasks,
    appWebPaths,
    rootWebPaths,
    allWebPaths,
    skipped,
  } = scan;

  if (videoTasks.length > 0 && !dryRun) {
    verifyFfmpegAvailable(ffmpegBin);
  }

  const withTargetLock = createTargetLock();
  const encodePromiseCache = new Map();
  const failures = [];

  let imagesEncoded = 0;
  let imagesReused = 0;
  let imagesDeleted = 0;
  let webpRecompressed = 0;
  let webpSkipped = 0;
  let videosEncoded = 0;
  let videosReused = 0;
  let videosDeleted = 0;

  let bytesBefore = 0;
  let bytesAfter = 0;

  for (const t of [...imageTasks, ...recompressTasks, ...videoTasks]) {
    bytesBefore += t.sizeBytes;
  }

  if (dryRun) {
    const seenImgHashes = new Set();
    for (const t of imageTasks) {
      const h = await hashFileSha256(t.srcPath);
      if (seenImgHashes.has(h)) imagesReused++;
      else {
        seenImgHashes.add(h);
        imagesEncoded++;
      }
    }
    const seenVideoHashes = new Set();
    for (const t of videoTasks) {
      const h = await hashFileSha256(t.srcPath);
      if (seenVideoHashes.has(h)) videosReused++;
      else {
        seenVideoHashes.add(h);
        videosEncoded++;
      }
    }
    bytesAfter = bytesBefore;
  } else {
    let processedImages = 0;
    const allImageTasks = [...imageTasks, ...recompressTasks];

    await runPool(allImageTasks, imageConcurrency, async (task) => {
      try {
        const sha = await hashFileSha256(task.srcPath);
        const cacheKey = `img:${task.kind}:${sha}`;

        let cachedPromise = encodePromiseCache.get(cacheKey);
        let isProducer = false;
        if (!cachedPromise) {
          isProducer = true;
          cachedPromise = (async () => {
            return withTargetLock(task.targetPath, async () => {
              const tempPath = makeTempPath(task.targetPath);
              try {
                await encodeImageToWebp(
                  task.srcPath,
                  tempPath,
                  recompressWebpMinBytes,
                  task.kind === "recompress-webp"
                );
                const tempStat = await fs.promises.stat(tempPath);
                if (!tempStat.isFile() || tempStat.size <= 0) {
                  throw new Error(`Empty WebP output for ${task.srcPath}`);
                }

                if (task.kind === "recompress-webp") {
                  if (tempStat.size < task.sizeBytes * 0.95) {
                    const finalSize = await replaceFileSafely(tempPath, task.targetPath);
                    webpRecompressed++;
                    bytesAfter += finalSize;
                    return { path: task.targetPath, size: finalSize, replaced: true };
                  }
                  await fs.promises.unlink(tempPath).catch(() => {});
                  webpSkipped++;
                  bytesAfter += task.sizeBytes;
                  return { path: task.targetPath, size: task.sizeBytes, replaced: false };
                }

                const finalSize = await replaceFileSafely(tempPath, task.targetPath);
                if (task.srcPath !== task.targetPath) {
                  await fs.promises.unlink(task.srcPath);
                  imagesDeleted++;
                }
                imagesEncoded++;
                bytesAfter += finalSize;
                return { path: task.targetPath, size: finalSize, replaced: true };
              } catch (err) {
                await fs.promises.unlink(tempPath).catch(() => {});
                throw err;
              }
            });
          })();
          encodePromiseCache.set(cacheKey, cachedPromise);
        }

        const result = await cachedPromise;
        if (!isProducer) {
          await withTargetLock(task.targetPath, async () => {
            if (task.kind === "recompress-webp") {
              if (!result.replaced) {
                webpSkipped++;
                bytesAfter += task.sizeBytes;
                return;
              }
              const tempPath = makeTempPath(task.targetPath);
              try {
                await fs.promises.copyFile(result.path, tempPath);
                const finalSize = await replaceFileSafely(tempPath, task.targetPath);
                webpRecompressed++;
                bytesAfter += finalSize;
              } catch (err) {
                await fs.promises.unlink(tempPath).catch(() => {});
                throw err;
              }
              return;
            }

            const tempPath = makeTempPath(task.targetPath);
            try {
              await fs.promises.copyFile(result.path, tempPath);
              const finalSize = await replaceFileSafely(tempPath, task.targetPath);
              if (task.srcPath !== task.targetPath) {
                await fs.promises.unlink(task.srcPath);
                imagesDeleted++;
              }
              imagesReused++;
              bytesAfter += finalSize;
            } catch (err) {
              await fs.promises.unlink(tempPath).catch(() => {});
              throw err;
            }
          });
        }
      } catch (err) {
        failures.push({
          file: path.relative(root, task.srcPath).replace(/\\/g, "/"),
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        processedImages++;
        if (processedImages % 500 === 0 || processedImages === allImageTasks.length) {
          logger.log(
            `[optimize:media] Images progress: ${processedImages}/${allImageTasks.length}`
          );
        }
      }
    });

    await runPool(videoTasks, videoConcurrency, async (task) => {
      try {
        const sha = await hashFileSha256(task.srcPath);
        const cacheKey = `vid:${sha}`;

        let cachedPromise = encodePromiseCache.get(cacheKey);
        let isProducer = false;
        if (!cachedPromise) {
          isProducer = true;
          cachedPromise = (async () => {
            return withTargetLock(task.targetPath, async () => {
              const relSrc = path.relative(root, task.srcPath).replace(/\\/g, "/");
              logger.log(
                `[optimize:media] Encoding video: ${relSrc} (${formatMB(task.sizeBytes)})...`
              );
              const tempPath = makeTempPath(task.targetPath);
              try {
                await encodeVideoToWebm(ffmpegBin, task.srcPath, tempPath);
                const finalSize = await replaceFileSafely(tempPath, task.targetPath);
                await fs.promises.unlink(task.srcPath);
                videosEncoded++;
                videosDeleted++;
                bytesAfter += finalSize;
                logger.log(
                  `[optimize:media] Encoded ${relSrc} -> .webm (${formatMB(task.sizeBytes)} -> ${formatMB(finalSize)})`
                );
                return { path: task.targetPath, size: finalSize };
              } catch (err) {
                await fs.promises.unlink(tempPath).catch(() => {});
                throw err;
              }
            });
          })();
          encodePromiseCache.set(cacheKey, cachedPromise);
        }

        const result = await cachedPromise;
        if (!isProducer) {
          await withTargetLock(task.targetPath, async () => {
            const tempPath = makeTempPath(task.targetPath);
            try {
              await fs.promises.copyFile(result.path, tempPath);
              const finalSize = await replaceFileSafely(tempPath, task.targetPath);
              await fs.promises.unlink(task.srcPath);
              videosReused++;
              videosDeleted++;
              bytesAfter += finalSize;
            } catch (err) {
              await fs.promises.unlink(tempPath).catch(() => {});
              throw err;
            }
          });
        }
      } catch (err) {
        failures.push({
          file: path.relative(root, task.srcPath).replace(/\\/g, "/"),
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  if (failures.length > 0) {
    for (const f of failures) {
      logger.error(`[optimize:media] FAILED: ${f.file}: ${f.error}`);
    }
    throw new Error(`[optimize:media] ${failures.length} media conversion(s) failed.`);
  }

  const rewriteReport = rewriteMediaReferences(
    root,
    { appWebPaths, rootWebPaths, allWebPaths },
    dryRun
  );

  const savedBytes = Math.max(0, bytesBefore - bytesAfter);
  const savedPct = bytesBefore > 0 ? ((savedBytes / bytesBefore) * 100).toFixed(1) : "0.0";

  const report = {
    dryRun,
    publicRootsCount: publicRoots.length,
    imagesTotal: imageTasks.length,
    imagesConverted: dryRun ? imageTasks.length : imagesEncoded + imagesReused,
    imagesEncoded,
    imagesReused,
    imagesDeleted,
    webpFound: recompressTasks.length,
    webpCandidates: recompressTasks.length,
    webpRecompressed,
    webpSkipped,
    videosTotal: videoTasks.length,
    videosConverted: dryRun ? videoTasks.length : videosEncoded + videosReused,
    videosEncoded,
    videosReused,
    videosDeleted,
    skipped,
    bytesBefore,
    bytesAfter,
    savedBytes,
    filesRewritten: rewriteReport.filesModified,
    replacementsMade: rewriteReport.totalReplacements,
    ...rewriteReport,
  };

  logger.log("\n=== Media Optimization Summary ===");
  logger.log(`Mode: ${dryRun ? "DRY RUN" : "APPLY"}`);
  logger.log(
    `Images (.png/.jpg/.jpeg/.gif -> .webp): ${report.imagesTotal} (${imagesEncoded} encoded, ${imagesReused} reused)`
  );
  logger.log(
    `Large .webp (> ${formatMB(recompressWebpMinBytes)}): ${report.webpCandidates} (${webpRecompressed} recompressed, ${webpSkipped} kept)`
  );
  logger.log(
    `Videos (.mp4/.mov/.avi/.mkv -> .webm): ${report.videosTotal} (${videosEncoded} encoded, ${videosReused} reused)`
  );
  if (!dryRun && bytesBefore > 0) {
    logger.log(
      `Total size: ${formatMB(bytesBefore)} -> ${formatMB(bytesAfter)} (-${formatMB(savedBytes)}, ${savedPct}% saved)`
    );
  }
  logger.log(
    `Skipped metadata icon files: ${skipped.metadataIcons}, skipped models/ dirs: ${skipped.models}`
  );
  logger.log(
    `Path rewrites: ${report.totalReplacements} replacement(s) across ${report.filesModified}/${report.textFilesScanned} file(s)`
  );
  logger.log(`Unmapped local media refs: ${report.unmappedRefs.length}`);
  if (report.unmappedRefs.length > 0) {
    for (const ref of report.unmappedRefs.slice(0, 25)) {
      logger.log(`  [unmapped] ${ref}`);
    }
    if (report.unmappedRefs.length > 25) {
      logger.log(`  ...and ${report.unmappedRefs.length - 25} more`);
    }
  }
  logger.log(`Dynamic template media literals: ${report.dynamicTemplates.length}`);
  if (report.dynamicTemplates.length > 0) {
    for (const tpl of report.dynamicTemplates.slice(0, 25)) {
      logger.log(`  [template] ${tpl}`);
    }
  }

  return report;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const dryRun = process.argv.includes("--dry-run");
  optimizeMedia({ dryRun }).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
