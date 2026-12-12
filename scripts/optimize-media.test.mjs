import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import sharp from "sharp";
import { optimizeMedia } from "./optimize-media.mjs";

sharp.cache(false);

const tempDirs = [];

function createTempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "optimize-media-test-"));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, "public"), { recursive: true });
  fs.mkdirSync(path.join(dir, "apps", "web", "public"), { recursive: true });
  fs.mkdirSync(path.join(dir, "apps", "web", "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "packages", "ui", "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
  return dir;
}

/**
 * Valid 2-frame 4x4 animated GIF buffer generated via sharp.
 */
async function buildTwoFrameGifBuffer() {
  const buf = Buffer.alloc(4 * 8 * 4, 255);
  for (let i = 0; i < 4 * 4 * 4; i += 4) {
    buf[i] = 255;
    buf[i + 1] = 0;
    buf[i + 2] = 0;
    buf[i + 3] = 255;
  }
  for (let i = 4 * 4 * 4; i < 4 * 8 * 4; i += 4) {
    buf[i] = 0;
    buf[i + 1] = 0;
    buf[i + 2] = 255;
    buf[i + 3] = 255;
  }
  return sharp(buf, { raw: { width: 4, height: 8, channels: 4, pageHeight: 4 } })
    .gif({ delay: [100, 100] })
    .toBuffer();
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("optimize-media script", () => {
  it("converts <=128px sprites losslessly, resizes >1920px images, converts animated GIFs, and deletes sources", async () => {
    const root = createTempWorkspace();
    const spritePng = path.join(root, "apps", "web", "public", "items", "sword.png");
    const largeJpg = path.join(root, "apps", "web", "public", "images", "banner.jpg");
    const animGif = path.join(root, "apps", "web", "public", "items", "torch.gif");
    fs.mkdirSync(path.dirname(spritePng), { recursive: true });
    fs.mkdirSync(path.dirname(largeJpg), { recursive: true });

    await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 20, g: 160, b: 90, alpha: 1 } },
    })
      .png()
      .toFile(spritePng);

    await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: { r: 200, g: 80, b: 40 } },
    })
      .jpeg({ quality: 95 })
      .toFile(largeJpg);

    fs.writeFileSync(animGif, await buildTwoFrameGifBuffer());

    const silentLogger = { log: () => {}, error: () => {} };
    const report = await optimizeMedia({ root, logger: silentLogger });

    assert.equal(report.imagesTotal, 3);
    assert.equal(report.imagesDeleted, 3);
    assert.equal(fs.existsSync(spritePng), false);
    assert.equal(fs.existsSync(largeJpg), false);
    assert.equal(fs.existsSync(animGif), false);

    const spriteWebp = spritePng.replace(/\.png$/, ".webp");
    const largeWebp = largeJpg.replace(/\.jpg$/, ".webp");
    const animWebp = animGif.replace(/\.gif$/, ".webp");

    assert.equal(fs.existsSync(spriteWebp), true);
    assert.equal(fs.existsSync(largeWebp), true);
    assert.equal(fs.existsSync(animWebp), true);

    const largeMeta = await sharp(await fs.promises.readFile(largeWebp)).metadata();
    assert.equal(largeMeta.width, 1920);
    assert.equal(largeMeta.height, 960);

    const gifMeta = await sharp(await fs.promises.readFile(animWebp), { animated: true }).metadata();
    assert.equal(gifMeta.pages, 2);
  });

  it("recompresses oversized existing .webp once and is idempotent on rerun", async () => {
    const root = createTempWorkspace();
    const bigWebp = path.join(root, "public", "photo.webp");

    // Top half incompressible random bytes, bottom half solid color -> lossless > 1 MB, resized q82 < 1 MB
    const width = 2200;
    const height = 1400;
    const raw = Buffer.alloc(width * height * 3);
    crypto.randomBytes(width * 600 * 3).copy(raw, 0);
    await sharp(raw, { raw: { width, height, channels: 3 } })
      .webp({ lossless: true })
      .toFile(bigWebp);

    const originalSize = fs.statSync(bigWebp).size;
    assert.ok(originalSize > 1024 * 1024);

    const silentLogger = { log: () => {}, error: () => {} };
    const first = await optimizeMedia({ root, logger: silentLogger });
    assert.equal(first.webpRecompressed, 1);

    const newSize = fs.statSync(bigWebp).size;
    assert.ok(newSize < originalSize * 0.5);

    const second = await optimizeMedia({ root, logger: silentLogger });
    assert.equal(second.webpCandidates, 0);
    assert.equal(second.webpRecompressed, 0);
  });

  it("skips metadata icons and models/ while still converting sprite sheets named icons.png", async () => {
    const root = createTempWorkspace();
    const ogPng = path.join(root, "apps", "web", "public", "og.png");
    const iconPng = path.join(root, "apps", "web", "public", "icon.png");
    const favPng = path.join(root, "apps", "web", "public", "favicon.png");
    const modelPng = path.join(root, "apps", "web", "public", "models", "tex.png");
    const spriteSheetPng = path.join(root, "apps", "web", "public", "create", "items", "icons.png");

    fs.mkdirSync(path.dirname(modelPng), { recursive: true });
    fs.mkdirSync(path.dirname(spriteSheetPng), { recursive: true });

    for (const file of [ogPng, iconPng, favPng, modelPng, spriteSheetPng]) {
      await sharp({
        create: { width: 32, height: 32, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
      })
        .png()
        .toFile(file);
    }

    const silentLogger = { log: () => {}, error: () => {} };
    const report = await optimizeMedia({ root, logger: silentLogger });

    assert.equal(report.imagesTotal, 1);
    assert.equal(fs.existsSync(ogPng), true);
    assert.equal(fs.existsSync(iconPng), true);
    assert.equal(fs.existsSync(favPng), true);
    assert.equal(fs.existsSync(modelPng), true);
    assert.equal(fs.existsSync(spriteSheetPng), false);
    assert.equal(fs.existsSync(spriteSheetPng.replace(/\.png$/, ".webp")), true);
  });

  it("rewrites only resolved local media paths across code, XML, and escaped markdown while preserving URLs and metadata", async () => {
    const root = createTempWorkspace();
    const heroPng = path.join(root, "apps", "web", "public", "images", "hero.png");
    const clickupPng = path.join(root, "apps", "web", "public", "clickup-media", "shot.png");
    const itemPng = path.join(root, "apps", "web", "public", "items", "gear.png");
    const ogPng = path.join(root, "apps", "web", "public", "og.png");

    for (const p of [heroPng, clickupPng, itemPng, ogPng]) {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      await sharp({
        create: { width: 16, height: 16, channels: 4, background: { r: 100, g: 120, b: 140, alpha: 1 } },
      })
        .png()
        .toFile(p);
    }

    const tsFile = path.join(root, "apps", "web", "src", "sample.ts");
    fs.writeFileSync(
      tsFile,
      [
        'const ASSET_BASE = "";',
        'const a = `${ASSET_BASE}/images/hero.png`;',
        'const b = "/og.png";',
        'const c = "https://raw.githubusercontent.com/example/gear.png";',
        'const d = "file:///C:/temp/local.png";',
        'const e = "/images/does-not-exist.png";',
        'const jsonEscaped = "### Gallery\\n/clickup-media/shot.png | shot.png\\n";',
      ].join("\n"),
      "utf8"
    );

    const xmlFile = path.join(root, "apps", "web", "src", "items.xml");
    fs.writeFileSync(xmlFile, "<item><icon>/items/gear.png</icon></item>", "utf8");

    const silentLogger = { log: () => {}, error: () => {} };
    const report = await optimizeMedia({ root, logger: silentLogger });

    const tsUpdated = fs.readFileSync(tsFile, "utf8");
    assert.ok(tsUpdated.includes("`${ASSET_BASE}/images/hero.webp`"));
    assert.ok(tsUpdated.includes('"/og.png"'));
    assert.ok(tsUpdated.includes('"https://raw.githubusercontent.com/example/gear.png"'));
    assert.ok(tsUpdated.includes('"file:///C:/temp/local.png"'));
    assert.ok(tsUpdated.includes('"/images/does-not-exist.png"'));
    assert.ok(tsUpdated.includes("/clickup-media/shot.webp | shot.png\\n"));

    const xmlUpdated = fs.readFileSync(xmlFile, "utf8");
    assert.equal(xmlUpdated, "<item><icon>/items/gear.webp</icon></item>");

    assert.equal(report.totalReplacements, 3);
    assert.ok(report.unmappedRefs.some((ref) => ref.includes("/images/does-not-exist.png")));
  });

  it("supports --dry-run without modifying files or paths", async () => {
    const root = createTempWorkspace();
    const imgPng = path.join(root, "apps", "web", "public", "images", "pic.png");
    fs.mkdirSync(path.dirname(imgPng), { recursive: true });
    await sharp({
      create: { width: 16, height: 16, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
    })
      .png()
      .toFile(imgPng);

    const codeFile = path.join(root, "apps", "web", "src", "app.ts");
    fs.writeFileSync(codeFile, 'export const pic = "/images/pic.png";\n', "utf8");

    const silentLogger = { log: () => {}, error: () => {} };
    const report = await optimizeMedia({ root, dryRun: true, logger: silentLogger });

    assert.equal(report.dryRun, true);
    assert.equal(report.imagesTotal, 1);
    assert.equal(report.totalReplacements, 1);
    assert.equal(fs.existsSync(imgPng), true);
    assert.equal(fs.existsSync(imgPng.replace(/\.png$/, ".webp")), false);
    assert.equal(fs.readFileSync(codeFile, "utf8"), 'export const pic = "/images/pic.png";\n');
  });

  it("throws when ffmpeg is missing and videos exist, but succeeds without ffmpeg when no videos exist", async () => {
    const rootNoVideos = createTempWorkspace();
    const silentLogger = { log: () => {}, error: () => {} };
    await optimizeMedia({ root: rootNoVideos, ffmpegBin: "nonexistent-ffmpeg-binary-xyz", logger: silentLogger });

    const rootWithVideo = createTempWorkspace();
    const fakeMp4 = path.join(rootWithVideo, "public", "demo.mp4");
    fs.writeFileSync(fakeMp4, Buffer.from("not-really-an-mp4"));

    await assert.rejects(
      () => optimizeMedia({ root: rootWithVideo, ffmpegBin: "nonexistent-ffmpeg-binary-xyz", logger: silentLogger }),
      /ffmpeg.*required/i
    );
  });

  it("converts duplicated videos via ffmpeg with hash deduplication and rewrites .webm paths", async () => {
    const ffmpegProbe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore", shell: false });
    if (ffmpegProbe.error || ffmpegProbe.status !== 0) {
      return;
    }

    const root = createTempWorkspace();
    const mp4One = path.join(root, "public", "videos", "clip.mp4");
    const mp4Two = path.join(root, "apps", "web", "public", "videos", "clip.mp4");
    fs.mkdirSync(path.dirname(mp4One), { recursive: true });
    fs.mkdirSync(path.dirname(mp4Two), { recursive: true });

    const gen = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=64x64:d=0.5",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=44100:cl=mono",
        "-shortest",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        mp4One,
      ],
      { stdio: "pipe", shell: false }
    );
    assert.equal(gen.status, 0, `ffmpeg fixture generation failed: ${gen.stderr?.toString()}`);
    fs.copyFileSync(mp4One, mp4Two);

    const codeFile = path.join(root, "apps", "web", "src", "video.ts");
    fs.writeFileSync(codeFile, 'export const src = "/videos/clip.mp4";\n', "utf8");

    const silentLogger = { log: () => {}, error: () => {} };
    const report = await optimizeMedia({ root, logger: silentLogger });

    assert.equal(report.videosTotal, 2);
    assert.equal(report.videosEncoded, 1);
    assert.equal(report.videosReused, 1);
    assert.equal(fs.existsSync(mp4One), false);
    assert.equal(fs.existsSync(mp4Two), false);
    assert.equal(fs.existsSync(mp4One.replace(/\.mp4$/, ".webm")), true);
    assert.equal(fs.existsSync(mp4Two.replace(/\.mp4$/, ".webm")), true);
    assert.equal(fs.readFileSync(codeFile, "utf8"), 'export const src = "/videos/clip.webm";\n');
  });
});
