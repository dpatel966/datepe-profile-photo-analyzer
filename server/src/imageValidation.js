import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';

export const ALLOWED_MIME_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PIXELS = 40_000_000;
const MAX_ANALYSIS_EDGE = 896;

export class ImageValidationError extends Error {
  constructor(message, code = 'INVALID_IMAGE') {
    super(message);
    this.name = 'ImageValidationError';
    this.code = code;
    this.status = 400;
  }
}

export async function inspectImage(file) {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    throw new ImageValidationError('Use a JPEG, PNG, or WebP image.', 'UNSUPPORTED_MEDIA_TYPE');
  }

  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected || !ALLOWED_MIME_TYPES.includes(detected.mime) || detected.mime !== file.mimetype) {
    throw new ImageValidationError('The file contents do not match a supported image type.');
  }

  try {
    const image = sharp(file.buffer, { failOn: 'error', limitInputPixels: MAX_PIXELS });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || !['jpeg', 'png', 'webp'].includes(metadata.format)) {
      throw new Error('Missing or unsupported image dimensions.');
    }
    return { width: metadata.width, height: metadata.height, format: metadata.format };
  } catch {
    throw new ImageValidationError('This image could not be decoded. Please choose a valid JPEG, PNG, or WebP file.');
  }
}

/** Decode once, normalize EXIF rotation, and create a compact analysis copy.
 * Original dimensions remain available from inspectImage for resolution scoring.
 */
export async function preprocessImage(file) {
  try {
    const buffer = await sharp(file.buffer, { failOn: 'error', limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({
        width: MAX_ANALYSIS_EDGE,
        height: MAX_ANALYSIS_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 76 })
      .toBuffer();
    return { ...file, buffer, mimetype: 'image/jpeg' };
  } catch {
    throw new ImageValidationError('This image could not be decoded. Please choose a valid JPEG, PNG, or WebP file.');
  }
}
