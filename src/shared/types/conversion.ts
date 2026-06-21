import type { ImageFormat } from './sticker';

export type ConversionStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface ConversionRequest {
  stickerId: string;
  targetFormat: ImageFormat;
  options: ConversionOptions;
}

export interface ConversionOptions {
  quality?: number;
  maxWidth?: number;
  maxHeight?: number;
  preserveAnimation?: boolean;
  loopCount?: number;
}

export interface ConversionResult {
  id: string;
  stickerId: string;
  sourceFormat: ImageFormat;
  targetFormat: ImageFormat;
  sourcePath: string;
  resultPath: string | null;
  status: ConversionStatus;
  errorMessage: string | null;
  fileSizeBefore: number | null;
  fileSizeAfter: number | null;
  conversionTimeMs: number | null;
  optionsJson: string;
  createdAt: string;
}

export interface ConversionProgress {
  jobId: string;
  status: ConversionStatus;
  progress: number;
  stickerId: string;
}
