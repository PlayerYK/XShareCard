#!/usr/bin/env node
/**
 * XShareCard - Zero-dependency build & Chrome Web Store packager.
 *
 * Outputs:
 *   dist/unpacked/               Clean unpacked extension ready for chrome://extensions
 *   dist/XShareCard-v<ver>.zip   Clean ZIP archive ready for Chrome Web Store upload
 *
 * Uses built-in node:zlib for deterministic ZIP creation (no shell exec/spawn).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const srcDir = path.join(rootDir, 'extension');
const distDir = path.join(rootDir, 'dist');
const unpackedDir = path.join(distDir, 'unpacked');

const args = new Set(process.argv.slice(2));
const cleanOnly = args.has('--clean');
const skipBump = args.has('--no-bump');

// Explicit allow-list of files/extensions to ship in the store package
const ALLOWED_EXTS = new Set(['.json', '.js', '.css', '.html', '.png']);

// Standard CRC-32 table for ZIP entries
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function toDosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1F) << 11) | ((date.getMinutes() & 0x3F) << 5) | ((date.getSeconds() >> 1) & 0x1F);
  const dosDate = (((year - 1980) & 0x7F) << 9) | (((date.getMonth() + 1) & 0x0F) << 5) | (date.getDate() & 0x1F);
  return { dosTime, dosDate };
}

/**
 * Creates a standard PKZIP buffer from an array of { name, data, mtime }.
 */
function createZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawData = entry.data;
    const compressed = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawData);
    const { dosTime, dosDate } = toDosDateTime(entry.mtime || new Date());

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034B50, 0); // signature
    localHeader.writeUInt16LE(20, 4);         // version needed
    localHeader.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);         // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014B50, 0); // signature
    centralHeader.writeUInt16LE(20, 4);         // version made by
    centralHeader.writeUInt16LE(20, 6);         // version needed
    centralHeader.writeUInt16LE(0x0800, 8);     // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);         // extra len
    centralHeader.writeUInt16LE(0, 32);         // comment len
    centralHeader.writeUInt16LE(0, 34);         // disk start
    centralHeader.writeUInt16LE(0, 36);         // internal attrs
    centralHeader.writeUInt32LE(0, 38);         // external attrs
    centralHeader.writeUInt32LE(offset, 42);    // local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054B50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function collectFiles(baseDir, currentDir = baseDir, list = []) {
  const items = fs.readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const item of items) {
    if (item.name.startsWith('.')) continue; // Skip .DS_Store, dotfiles
    const fullPath = path.join(currentDir, item.name);
    if (item.isDirectory()) {
      collectFiles(baseDir, fullPath, list);
    } else if (item.isFile()) {
      const ext = path.extname(item.name).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) {
        throw new Error(`Unexpected file extension in extension/: ${path.relative(baseDir, fullPath)}`);
      }
      const relPosix = path.relative(baseDir, fullPath).split(path.sep).join('/');
      list.push({ fullPath, relPosix });
    }
  }
  return list;
}

function bumpLastVersionSegment(versionStr) {
  const parts = String(versionStr || '1.0.0').trim().split('.');
  const lastIdx = parts.length - 1;
  const lastNum = Number.parseInt(parts[lastIdx], 10);
  if (!Number.isFinite(lastNum) || lastNum < 0) {
    throw new Error(`Invalid version format: ${versionStr}`);
  }
  parts[lastIdx] = String(lastNum + 1);
  return parts.join('.');
}

function main() {
  if (fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
  if (cleanOnly) {
    console.log('Cleaned dist/');
    return;
  }

  const manifestPath = path.join(srcDir, 'manifest.json');
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('extension/manifest.json not found');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const prevVersion = String(manifest.version || '1.0.0').replace(/[^0-9.]/g, '') || '1.0.0';
  const nextVersion = skipBump ? prevVersion : bumpLastVersionSegment(prevVersion);

  if (nextVersion !== prevVersion) {
    manifest.version = nextVersion;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      pkg.version = nextVersion;
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    }
    console.log(`Bumped version: ${prevVersion} -> ${nextVersion}`);
  }

  const safeVersion = nextVersion;

  const files = collectFiles(srcDir);
  fs.mkdirSync(unpackedDir, { recursive: true });

  const zipEntries = [];
  for (const file of files) {
    const targetPath = path.join(unpackedDir, file.relPosix);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const data = fs.readFileSync(file.fullPath);
    const stat = fs.statSync(file.fullPath);
    fs.writeFileSync(targetPath, data);
    zipEntries.push({
      name: file.relPosix,
      data,
      mtime: stat.mtime
    });
  }

  // Always emit the ready-to-upload Chrome Web Store zip archive in dist/
  const zipFilename = `XShareCard-v${safeVersion}.zip`;
  const zipPath = path.join(distDir, zipFilename);
  const zipBuf = createZipBuffer(zipEntries);
  fs.writeFileSync(zipPath, zipBuf);

  console.log(`Built unpacked extension -> dist/unpacked/ (${files.length} files)`);
  console.log(`Packaged store release   -> dist/${zipFilename} (${(zipBuf.length / 1024).toFixed(1)} KB)`);
}

main();
