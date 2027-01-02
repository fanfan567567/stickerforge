import type { ImageFormat } from '../types/sticker';

export interface FormatMeta {
  format: ImageFormat;
  extension: string;
  mimeType: string;
  supportsAnimation: boolean;
  supportsTransparency: boolean;
}

export const FORMAT_META: Record<ImageFormat, FormatMeta> = {
  gif: {
    format: 'gif',
    extension: '.gif',
    mimeType: 'image/gif',
    supportsAnimation: true,
    supportsTransparency: true,
  },
  png: {
    format: 'png',
    extension: '.png',
    mimeType: 'image/png',
    supportsAnimation: false,
    supportsTransparency: true,
  },
  webp: {
    format: 'webp',
    extension: '.webp',
    mimeType: 'image/webp',
    supportsAnimation: true,
    supportsTransparency: true,
  },
  apng: {
    format: 'apng',
    extension: '.apng',
    mimeType: 'image/apng',
    supportsAnimation: true,
    supportsTransparency: true,
  },
  jpg: {
    format: 'jpg',
    extension: '.jpg',
    mimeType: 'image/jpeg',
    supportsAnimation: false,
    supportsTransparency: false,
  },
  jpeg: {
    format: 'jpeg',
    extension: '.jpg',
    mimeType: 'image/jpeg',
    supportsAnimation: false,
    supportsTransparency: false,
  },
  bmp: {
    format: 'bmp',
    extension: '.bmp',
    mimeType: 'image/bmp',
    supportsAnimation: false,
    supportsTransparency: false,
  },
  tiff: {
    format: 'tiff',
    extension: '.tiff',
    mimeType: 'image/tiff',
    supportsAnimation: false,
    supportsTransparency: true,
  },
  avif: {
    format: 'avif',
    extension: '.avif',
    mimeType: 'image/avif',
    supportsAnimation: true,
    supportsTransparency: true,
  },
  webm: {
    format: 'webm',
    extension: '.webm',
    mimeType: 'video/webm',
    supportsAnimation: true,
    supportsTransparency: true,
  },
  tgs: {
    format: 'tgs',
    extension: '.tgs',
    mimeType: 'application/x-tgs',
    supportsAnimation: true,
    supportsTransparency: true,
  },
};

export const SUPPORTED_FORMATS: ImageFormat[] = Object.keys(FORMAT_META) as ImageFormat[];

export const MAGIC_BYTES: Record<ImageFormat, number[][]> = {
  gif: [[0x47, 0x49, 0x46, 0x38]],
  png: [[0x89, 0x50, 0x4E, 0x47]],
  apng: [[0x89, 0x50, 0x4E, 0x47]],
  webp: [[0x52, 0x49, 0x46, 0x46]],
  jpg: [[0xFF, 0xD8, 0xFF]],
  jpeg: [[0xFF, 0xD8, 0xFF]],
  bmp: [[0x42, 0x4D]],
  tiff: [[0x49, 0x49, 0x2A, 0x00], [0x4D, 0x4D, 0x00, 0x2A]],
  avif: [[0x00, 0x00, 0x00, 0x1C, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]],
  webm: [[0x1A, 0x45, 0xDF, 0xA3]],
  tgs: [[0x1F, 0x8B]],
};
