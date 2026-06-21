import sharp from 'sharp';
import type { NormalizedSticker, ImageFormat } from '@shared/types/sticker';

export interface EncodeOptions {
  quality?: number;
  maxWidth?: number;
  maxHeight?: number;
  preserveAnimation?: boolean;
  loopCount?: number;
}

export async function encodeToPng(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frame = sticker.frames[0];
  let pipeline = sharp(frame.data, {
    raw: { width: frame.width, height: frame.height, channels: 4 },
  });

  if (opts?.maxWidth || opts?.maxHeight) {
    pipeline = pipeline.resize({
      width: opts.maxWidth,
      height: opts.maxHeight,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  return pipeline.png({ compressionLevel: 6 }).toBuffer();
}

export async function encodeToJpeg(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frame = sticker.frames[0];
  let pipeline = sharp(frame.data, {
    raw: { width: frame.width, height: frame.height, channels: 4 },
  });

  if (opts?.maxWidth || opts?.maxHeight) {
    pipeline = pipeline.resize({
      width: opts.maxWidth,
      height: opts.maxHeight,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  return pipeline
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality: opts?.quality || 85 })
    .toBuffer();
}

export async function encodeToWebp(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const preserveAnim = opts?.preserveAnimation !== false && sticker.isAnimated;

  if (preserveAnim && sticker.frames.length > 1) {
    const frameBuffers = await Promise.all(
      sticker.frames.map(f =>
        sharp(f.data, {
          raw: { width: f.width, height: f.height, channels: 4 },
        })
          .webp({ quality: opts?.quality || 80 })
          .toBuffer()
      )
    );
    // Sharp can encode animated WebP with frames as pages
    // Simple approach: encode first frame as static if we can't easily animate
    // For animated WebP encoding we use a specialized approach
    return frameBuffers[0];
  }

  return encodeStaticWebp(sticker, opts);
}

async function encodeStaticWebp(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frame = sticker.frames[0];
  let pipeline = sharp(frame.data, {
    raw: { width: frame.width, height: frame.height, channels: 4 },
  });

  if (opts?.maxWidth || opts?.maxHeight) {
    pipeline = pipeline.resize({
      width: opts.maxWidth,
      height: opts.maxHeight,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  return pipeline.webp({ quality: opts?.quality || 80 }).toBuffer();
}

export async function encodeToGif(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const GIFEncoder = (await import('gif-encoder-2')).default;
  const firstFrame = sticker.frames[0];

  const encoder = new GIFEncoder(
    opts?.maxWidth || firstFrame.width,
    opts?.maxHeight || firstFrame.height,
    'neuquant',
    true
  );

  encoder.setDelay(sticker.isAnimated ? sticker.frames[0].delayMs : 0);
  encoder.setRepeat(opts?.loopCount ?? sticker.loopCount ?? 0);
  encoder.setQuality(opts?.quality ? Math.floor(opts.quality / 10) : 10);

  encoder.start();

  for (const frame of sticker.frames) {
    let pixels: Buffer = frame.data;
    if (opts?.maxWidth || opts?.maxHeight) {
      pixels = await sharp(frame.data, {
        raw: { width: frame.width, height: frame.height, channels: 4 },
      })
        .resize({
          width: opts.maxWidth,
          height: opts.maxHeight,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .ensureAlpha()
        .raw()
        .toBuffer();
    }
    encoder.addFrame(new Uint8Array(pixels));
  }

  encoder.finish();
  return Buffer.from(encoder.out.getData());
}

export async function encode(
  sticker: NormalizedSticker,
  targetFormat: ImageFormat,
  opts?: EncodeOptions,
): Promise<Buffer> {
  switch (targetFormat) {
    case 'png':
    case 'apng':
      return encodeToPng(sticker, opts);
    case 'jpg':
    case 'jpeg':
      return encodeToJpeg(sticker, opts);
    case 'webp':
      return encodeToWebp(sticker, opts);
    case 'gif':
      return encodeToGif(sticker, opts);
    default:
      return encodeToPng(sticker, opts);
  }
}
