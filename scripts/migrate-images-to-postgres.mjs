import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(import.meta.dirname, '..', '.env') });

const retryFailedOnly = process.argv.includes('--retry-failed');
const backendDir = path.resolve(import.meta.dirname, '..');
const rawStorageRoot = process.env.STORAGE_ROOT_PATH?.trim() || '../storage';
const storageRoot = path.isAbsolute(rawStorageRoot)
  ? path.resolve(rawStorageRoot)
  : path.resolve(backendDir, rawStorageRoot);
const publicRoot = path.resolve(storageRoot, 'public');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function detectImage(buf) {
  if (!buf || buf.length < 8) return null;
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
    return { mimeType: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 3 < buf.length) {
      if (buf[offset] !== 0xff) break;
      while (offset < buf.length && buf[offset] === 0xff) offset += 1;
      const marker = buf[offset++];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        continue;
      }
      const len = buf.readUInt16BE(offset);
      if (len < 2 || offset + len > buf.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buf.length) {
        return {
          mimeType: 'image/jpeg',
          height: buf.readUInt16BE(offset + 3),
          width: buf.readUInt16BE(offset + 5),
        };
      }
      offset += len;
    }
    return null;
  }
  // GIF
  if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') {
    if (buf.length < 10) return null;
    return { mimeType: 'image/gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WEBP
  if (buf.length >= 16 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      return {
        mimeType: 'image/webp',
        width: 1 + buf.readUIntLE(24, 3),
        height: 1 + buf.readUIntLE(27, 3),
      };
    }
    if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      return {
        mimeType: 'image/webp',
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
    if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      return {
        mimeType: 'image/webp',
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
  }
  return null;
}

function decodeImgproxyLocalKey(url) {
  if (typeof url !== 'string') return null;
  const parts = url.split('/');
  const encoded = parts[parts.length - 1];
  if (!encoded) return null;
  try {
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const decoded = Buffer.from(padded, 'base64').toString('utf8');
    if (decoded.startsWith('local:///')) {
      return decoded.slice('local:///'.length).replace(/^\/+/, '');
    }
  } catch {
    return null;
  }
  return null;
}

async function run() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required.');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const summary = {
    discovered: 0,
    migrated: 0,
    skipped: 0,
    failed: 0,
    unresolved: 0,
    associationsLinked: 0,
    details: [],
  };

  try {
    const whereClause = retryFailedOnly
      ? `WHERE migration_status LIKE 'FAILED%' OR data IS NULL`
      : '';
    const assetsRes = await pool.query(
      `
      SELECT
        id,
        storage_key,
        original_filename,
        mime_type,
        size_bytes,
        checksum_sha256,
        migration_status,
        (data IS NOT NULL) AS has_data
      FROM file_assets
      ${whereClause}
      ORDER BY created_at ASC
      `
    );

    summary.discovered = assetsRes.rows.length;
    const keyToAssetId = new Map();

    for (const row of assetsRes.rows) {
      keyToAssetId.set(row.storage_key, row.id);

      // Skip already verified assets (idempotency).
      if (row.has_data && row.checksum_sha256) {
        const verifyRes = await pool.query(`SELECT data FROM file_assets WHERE id = $1::uuid`, [
          row.id,
        ]);
        const storedBuf = verifyRes.rows[0]?.data;
        if (storedBuf && sha256(storedBuf) === row.checksum_sha256) {
          summary.skipped += 1;
          summary.details.push({ id: row.id, storageKey: row.storage_key, status: 'SKIPPED_VERIFIED' });
          continue;
        }
      }

      const cleanKey = String(row.storage_key || '').replace(/^[/\\]+/, '');
      const fullPath = path.resolve(publicRoot, cleanKey);
      if (!fullPath.startsWith(`${publicRoot}${path.sep}`)) {
        await pool.query(
          `UPDATE file_assets SET migration_status = 'FAILED_INVALID_PATH', migration_note = $2, updated_at = NOW() WHERE id = $1::uuid`,
          [row.id, 'Storage key escapes public root directory']
        );
        summary.failed += 1;
        summary.details.push({ id: row.id, storageKey: row.storage_key, status: 'FAILED_INVALID_PATH' });
        continue;
      }

      let fileBuf;
      try {
        fileBuf = await fs.readFile(fullPath);
      } catch (err) {
        const note =
          err && err.code === 'ENOENT'
            ? `Original source file not found at ${cleanKey}`
            : `Failed reading source file: ${err?.message || 'unknown error'}`;
        await pool.query(
          `UPDATE file_assets SET migration_status = 'FAILED_SOURCE_MISSING', migration_note = $2, updated_at = NOW() WHERE id = $1::uuid`,
          [row.id, note]
        );
        summary.failed += 1;
        summary.details.push({ id: row.id, storageKey: row.storage_key, status: 'FAILED_SOURCE_MISSING', note });
        continue;
      }

      const info = detectImage(fileBuf);
      if (!info) {
        await pool.query(
          `UPDATE file_assets SET migration_status = 'FAILED_INVALID_IMAGE', migration_note = $2, updated_at = NOW() WHERE id = $1::uuid`,
          [row.id, 'Source bytes failed image magic-byte/dimension validation']
        );
        summary.failed += 1;
        summary.details.push({ id: row.id, storageKey: row.storage_key, status: 'FAILED_INVALID_IMAGE' });
        continue;
      }

      const checksum = sha256(fileBuf);
      await pool.query(
        `
        UPDATE file_assets
        SET
          data = $2,
          checksum_sha256 = $3,
          mime_type = $4,
          size_bytes = $5,
          width = $6,
          height = $7,
          migration_status = 'MIGRATED',
          migration_note = 'Migrated from local storage/public; original file retained',
          updated_at = NOW()
        WHERE id = $1::uuid
        `,
        [row.id, fileBuf, checksum, info.mimeType, fileBuf.length, info.width, info.height]
      );

      // Re-read from PostgreSQL and verify SHA-256 matches byte-for-byte.
      const checkRes = await pool.query(
        `SELECT data, checksum_sha256 FROM file_assets WHERE id = $1::uuid`,
        [row.id]
      );
      const readBack = checkRes.rows[0]?.data;
      const readChecksum = readBack ? sha256(readBack) : null;
      if (readChecksum !== checksum) {
        await pool.query(
          `UPDATE file_assets SET migration_status = 'FAILED_CHECKSUM_MISMATCH', migration_note = $2, updated_at = NOW() WHERE id = $1::uuid`,
          [row.id, `Expected ${checksum}, got ${readChecksum}`]
        );
        summary.failed += 1;
        summary.details.push({ id: row.id, storageKey: row.storage_key, status: 'FAILED_CHECKSUM_MISMATCH' });
        continue;
      }

      await pool.query(
        `UPDATE file_assets SET migration_status = 'VERIFIED', updated_at = NOW() WHERE id = $1::uuid`,
        [row.id]
      );
      summary.migrated += 1;
      summary.details.push({
        id: row.id,
        storageKey: row.storage_key,
        status: 'VERIFIED',
        bytes: fileBuf.length,
        dimensions: `${info.width}x${info.height}`,
        checksumSha256: checksum,
      });
    }

    // Reconcile legacy admin_entity_meta.imageUrl(s) -> relational product_images / service_images
    const metaRes = await pool.query(
      `SELECT entity_type, entity_id, payload FROM admin_entity_meta WHERE entity_type IN ('PRODUCT', 'SERVICE')`
    );

    const existingProducts = new Set(
      (await pool.query(`SELECT id FROM products`)).rows.map((r) => r.id)
    );
    const existingServices = new Set(
      (await pool.query(`SELECT id FROM services`)).rows.map((r) => r.id)
    );

    for (const metaRow of metaRes.rows) {
      const payload = metaRow.payload || {};
      const urls = Array.isArray(payload.imageUrls)
        ? payload.imageUrls
        : typeof payload.imageUrl === 'string' && payload.imageUrl
          ? [payload.imageUrl]
          : [];
      if (urls.length === 0) continue;

      const isProduct = metaRow.entity_type === 'PRODUCT';
      const exists = isProduct
        ? existingProducts.has(metaRow.entity_id)
        : existingServices.has(metaRow.entity_id);
      if (!exists) {
        summary.unresolved += 1;
        summary.details.push({
          entityType: metaRow.entity_type,
          entityId: metaRow.entity_id,
          status: 'UNRESOLVED_ORPHANED_ENTITY_META',
        });
        continue;
      }

      const relTable = isProduct ? 'product_images' : 'service_images';
      const fkCol = isProduct ? 'product_id' : 'service_id';
      const existingCountRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM ${relTable} WHERE ${fkCol} = $1::uuid`,
        [metaRow.entity_id]
      );
      if (existingCountRes.rows[0].cnt > 0) continue;

      let order = 0;
      for (const rawUrl of urls) {
        const key = decodeImgproxyLocalKey(rawUrl);
        const assetId = key ? keyToAssetId.get(key) : null;
        if (!assetId) {
          summary.unresolved += 1;
          summary.details.push({
            entityType: metaRow.entity_type,
            entityId: metaRow.entity_id,
            status: 'UNRESOLVED_META_URL',
            rawUrl,
          });
          continue;
        }
        await pool.query(
          `INSERT INTO ${relTable} (${fkCol}, file_asset_id, display_order) VALUES ($1::uuid, $2::uuid, $3) ON CONFLICT DO NOTHING`,
          [metaRow.entity_id, assetId, order]
        );
        order += 1;
        summary.associationsLinked += 1;
      }
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
