import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { deflateRawSync } from "node:zlib";

const root = process.cwd();
const distDir = resolve(root, "dist");
const esmDir = resolve(distDir, "esm");

if (!existsSync(esmDir)) {
  throw new Error("Missing dist/esm. Run `npm run build:ts` first.");
}

// Pure-Node deterministic ZIP writer (no external zip binary required).
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(entries, outputPath) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Deterministic DOS timestamp: 2026-01-01 00:00:00
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  const sorted = [...entries].sort((a, b) =>
    a.zipPath.localeCompare(b.zipPath, "en")
  );

  for (const entry of sorted) {
    const nameBuf = Buffer.from(entry.zipPath, "utf8");
    const rawData = readFileSync(entry.absPath);
    const compressed = deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressed.length < rawData.length;
    const body = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed to extract
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(body.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, body);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(body.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + body.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  writeFileSync(outputPath, Buffer.concat([...localParts, centralBuf, eocd]));
}

function walkFiles(dir, baseDir = dir, ignoreFn = () => false) {
  const results = [];
  for (const name of readdirSync(dir)) {
    const absPath = join(dir, name);
    const relPath = relative(baseDir, absPath).split("\\").join("/");
    if (ignoreFn(relPath, name)) continue;
    const st = statSync(absPath);
    if (st.isDirectory()) {
      results.push(...walkFiles(absPath, baseDir, ignoreFn));
    } else if (st.isFile()) {
      results.push({ absPath, zipPath: relPath });
    }
  }
  return results;
}

function stageTarget(targetName, manifestFileName) {
  const stageDir = resolve(distDir, targetName);
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(resolve(stageDir, "src"), { recursive: true });
  mkdirSync(resolve(stageDir, "icons"), { recursive: true });
  mkdirSync(resolve(stageDir, "shared"), { recursive: true });

  cpSync(
    resolve(root, "extension", manifestFileName),
    resolve(stageDir, "manifest.json")
  );
  cpSync(resolve(root, "extension/src"), resolve(stageDir, "src"), {
    recursive: true,
  });

  // Copy PNG icons required by manifest.
  for (const icon of ["icon-16.png", "icon-32.png", "icon-48.png", "icon-128.png"]) {
    const srcIcon = resolve(root, "extension/icons", icon);
    if (!existsSync(srcIcon)) {
      throw new Error(`Missing extension icon: ${srcIcon}`);
    }
    cpSync(srcIcon, resolve(stageDir, "icons", icon));
  }

  // Copy readable compiled ESM library modules (exclude cli.js & .d.ts).
  for (const file of ["index.js", "regex.js", "sanitizer.js", "templates.js", "types.js"]) {
    const srcFile = resolve(esmDir, file);
    if (existsSync(srcFile)) {
      cpSync(srcFile, resolve(stageDir, "shared", file));
    }
  }

  return stageDir;
}

// 1. Build Chrome extension zip
const chromeStage = stageTarget("chrome", "manifest.chrome.json");
const chromeZipPath = resolve(distDir, "chrome.zip");
createZip(walkFiles(chromeStage), chromeZipPath);

// 2. Build Firefox extension xpi
const firefoxStage = stageTarget("firefox", "manifest.firefox.json");
const firefoxXpiPath = resolve(distDir, "firefox.xpi");
createZip(walkFiles(firefoxStage), firefoxXpiPath);

// 3. Build AMO source archive (reproducible clean repo tree)
const SOURCE_EXCLUDED_TOP = new Set([
  ".git",
  "node_modules",
  "dist",
  "cws-handoff",
  ".npmrc",
]);
const sourceEntries = walkFiles(root, root, (relPath, name) => {
  const top = relPath.split("/")[0];
  if (SOURCE_EXCLUDED_TOP.has(top)) return true;
  if (name === ".DS_Store" || name.endsWith(".log")) return true;
  if (relPath === "scripts/generate-assets.py") return true;
  return false;
});
const sourceZipPath = resolve(distDir, "source.zip");
createZip(sourceEntries, sourceZipPath);

console.log(
  JSON.stringify(
    {
      chromeZip: chromeZipPath,
      firefoxXpi: firefoxXpiPath,
      sourceZip: sourceZipPath,
      chromeEntries: walkFiles(chromeStage).length,
      firefoxEntries: walkFiles(firefoxStage).length,
      sourceEntries: sourceEntries.length,
    },
    null,
    2
  )
);
