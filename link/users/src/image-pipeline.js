'use strict';
/**
 * image-pipeline.js
 * go.parumenn.com プラットフォーム用 画像処理モジュール
 *
 * 対応方針（一般公開前の対応方針.md #5 / 要件定義 C5・X4）:
 *   - 1ファイルの容量制限を設ける（既定: 受付上限 5MB）
 *   - 形式ホワイトリスト（jpeg / png / webp）＋マジックバイト確認
 *     （拡張子・Content-Type 申告だけを信用しない）
 *   - 再エンコードで Exif 等のメタデータを除去し、リサイズ＋WebP化して保存する
 *   - SVG はスクリプト混入の温床になるため受け付けない
 *
 * sharp の扱い:
 *   - sharp がある環境では processImage() が再エンコードまで行う。
 *   - sharp が無い環境では validateImage()（検証のみ）がそのまま使え、
 *     processImage() は { ok:false, error:'sharp_unavailable' } を返す。
 *     → 「検証関数のみでも可動する構造」。統合時は item-users 側に sharp を
 *       依存追加すること（README 参照）。
 *
 * 使い方:
 *   const { validateImage, processImage } = require('./image-pipeline');
 *   const v = validateImage(buffer);           // 同期・依存なし
 *   if (!v.ok) reject(v.error);
 *   const out = await processImage(buffer);    // sharp があれば再エンコード
 *   // out = { ok, buffer, meta: { format, width, height, size, originalSize,
 *   //         originalFormat, metadataStripped: true } }
 */

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 受付上限 5MB（対応方針 #5 の目安）
const DEFAULT_MAX_DIMENSION = 4096; // 一辺の上限 px（検証段階の暴走防止）
const DEFAULT_OUTPUT_MAX_WIDTH = 1600; // 保存時の最大幅
const DEFAULT_OUTPUT_MAX_HEIGHT = 1600; // 保存時の最大高さ
const DEFAULT_WEBP_QUALITY = 82;

const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'];

/* ------------------------------------------------------------------ */
/* マジックバイト判定                                                  */
/* ------------------------------------------------------------------ */

/**
 * バッファ先頭のマジックバイトから実形式を判定する。
 * @returns {'jpeg'|'png'|'webp'|'gif'|'bmp'|'svg'|'unknown'}
 */
function detectFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    // SVG（テキスト）だけは短くても判定を試みる
    if (Buffer.isBuffer(buffer) && looksLikeSvg(buffer)) return 'svg';
    return 'unknown';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) return 'png';
  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return 'webp';
  // GIF: "GIF8"
  if (buffer.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  // BMP: "BM"
  if (buffer.toString('ascii', 0, 2) === 'BM') return 'bmp';
  if (looksLikeSvg(buffer)) return 'svg';
  return 'unknown';
}

function looksLikeSvg(buffer) {
  const head = buffer.toString('utf8', 0, Math.min(buffer.length, 512)).trimStart();
  return head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'));
}

/* ------------------------------------------------------------------ */
/* 寸法取得（sharp なしでも最低限読める範囲）                          */
/* ------------------------------------------------------------------ */

function pngDimensions(buffer) {
  // IHDR: 幅 16-19, 高さ 20-23 (big endian)
  if (buffer.length < 24) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function jpegDimensions(buffer) {
  // SOF0/SOF2 マーカーを探す簡易パーサ
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    const marker = buffer[offset + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    const len = buffer.readUInt16BE(offset + 2);
    if (len < 2) return null;
    offset += 2 + len;
  }
  return null;
}

function webpDimensions(buffer) {
  // VP8X の場合のみ簡易対応（VP8/VP8L は sharp 側に任せる）
  if (buffer.toString('ascii', 12, 16) === 'VP8X' && buffer.length >= 30) {
    const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
    const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    return { width, height };
  }
  return null;
}

function readDimensions(buffer, format) {
  try {
    if (format === 'png') return pngDimensions(buffer);
    if (format === 'jpeg') return jpegDimensions(buffer);
    if (format === 'webp') return webpDimensions(buffer);
  } catch {
    return null;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 検証                                                                */
/* ------------------------------------------------------------------ */

/**
 * 画像バッファを検証する（同期・外部依存なし）。
 * @param {Buffer} buffer
 * @param {object} [options]
 * @param {number} [options.maxBytes]
 * @param {number} [options.maxDimension]
 * @param {string} [options.declaredMime] 申告された Content-Type（あれば突き合わせ）
 * @returns {{ok:true, format:string, size:number, dimensions:{width,height}|null}
 *          | {ok:false, error:string, detail?:string}}
 * error コード:
 *   empty / too_large / unsupported_format / format_mismatch /
 *   dimensions_unreadable / dimensions_too_large
 */
function validateImage(buffer, options = {}) {
  const maxBytes = options.maxBytes || DEFAULT_MAX_BYTES;
  const maxDimension = options.maxDimension || DEFAULT_MAX_DIMENSION;

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'empty' };
  }
  if (buffer.length > maxBytes) {
    return { ok: false, error: 'too_large', detail: `${buffer.length} > ${maxBytes}` };
  }

  const format = detectFormat(buffer);
  if (!ALLOWED_FORMATS.includes(format)) {
    return { ok: false, error: 'unsupported_format', detail: format };
  }

  // 申告MIMEと実形式の不一致はなりすましとして弾く
  if (options.declaredMime) {
    const mimeToFormat = {
      'image/jpeg': 'jpeg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const declared = mimeToFormat[String(options.declaredMime).toLowerCase()];
    if (declared && declared !== format) {
      return { ok: false, error: 'format_mismatch', detail: `${declared} != ${format}` };
    }
  }

  const dimensions = readDimensions(buffer, format);
  if (dimensions) {
    if (dimensions.width > maxDimension || dimensions.height > maxDimension) {
      return {
        ok: false,
        error: 'dimensions_too_large',
        detail: `${dimensions.width}x${dimensions.height}`,
      };
    }
  }

  return { ok: true, format, size: buffer.length, dimensions };
}

/* ------------------------------------------------------------------ */
/* 再エンコード（sharp がある場合）                                    */
/* ------------------------------------------------------------------ */

let sharpModule = null;
let sharpLoadAttempted = false;
function loadSharp() {
  if (sharpLoadAttempted) return sharpModule;
  sharpLoadAttempted = true;
  try {
    // eslint-disable-next-line global-require
    sharpModule = require('sharp');
  } catch {
    sharpModule = null;
  }
  return sharpModule;
}

/** テスト/統合時に sharp の有無を差し替えるためのフック */
function _setSharpForTest(mod) {
  sharpModule = mod;
  sharpLoadAttempted = true;
}
function sharpAvailable() {
  return loadSharp() != null;
}

/**
 * 画像を再エンコードしてメタデータを除去し、保存用バッファを返す。
 * - 出力は WebP（透過が不要な場合も WebP で統一。C5 の「WebP化」方針）
 * - リサイズ: maxWidth/maxHeight に収まるよう縮小（拡大はしない）
 * - Exif/ICC 等は sharp の既定動作で除去される（withMetadata を呼ばない）
 *
 * @param {Buffer} buffer
 * @param {object} [options] validateImage の options ＋
 * @param {number} [options.maxWidth] [options.maxHeight] [options.quality]
 * @returns {Promise<{ok:true, buffer:Buffer, meta:object} | {ok:false, error:string, detail?:string}>}
 */
async function processImage(buffer, options = {}) {
  const v = validateImage(buffer, options);
  if (!v.ok) return v;

  const sharp = loadSharp();
  if (!sharp) {
    return { ok: false, error: 'sharp_unavailable', detail: 'validation passed; re-encode requires sharp' };
  }

  const maxWidth = options.maxWidth || DEFAULT_OUTPUT_MAX_WIDTH;
  const maxHeight = options.maxHeight || DEFAULT_OUTPUT_MAX_HEIGHT;
  const quality = options.quality || DEFAULT_WEBP_QUALITY;

  try {
    const pipeline = sharp(buffer, { failOn: 'error' })
      .rotate() // Exif Orientation を画素に焼き込んでからメタを捨てる
      .resize({ width: maxWidth, height: maxHeight, fit: 'inside', withoutEnlargement: true })
      .webp({ quality });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return {
      ok: true,
      buffer: data,
      meta: {
        format: 'webp',
        width: info.width,
        height: info.height,
        size: data.length,
        originalSize: buffer.length,
        originalFormat: v.format,
        originalDimensions: v.dimensions,
        metadataStripped: true,
      },
    };
  } catch (err) {
    return { ok: false, error: 'decode_failed', detail: String(err && err.message || err) };
  }
}

module.exports = {
  validateImage,
  processImage,
  detectFormat,
  readDimensions,
  sharpAvailable,
  _setSharpForTest,
  ALLOWED_FORMATS,
  DEFAULT_MAX_BYTES,
  DEFAULT_OUTPUT_MAX_WIDTH,
  DEFAULT_OUTPUT_MAX_HEIGHT,
};
