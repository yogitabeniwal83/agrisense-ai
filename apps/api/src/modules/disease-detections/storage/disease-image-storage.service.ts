import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { ApiException } from '../../../common/exceptions/api.exception';

const imageTypes = new Map([
  ['image/jpeg', { extension: '.jpg', signature: (data: Buffer) => jpeg(data) }],
  ['image/png', { extension: '.png', signature: (data: Buffer) => png(data) }],
  ['image/webp', { extension: '.webp', signature: (data: Buffer) => webp(data) }],
]);

export interface DiseaseImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

@Injectable()
export class DiseaseImageStorageService {
  private readonly root: string;
  private readonly maxBytes: number;

  constructor(config: ConfigService) {
    this.root = resolve(config.get<string>('disease.storagePath') ?? '.data/disease-images');
    this.maxBytes = config.get<number>('disease.maxImageBytes') ?? 8 * 1024 * 1024;
  }

  validate(file?: DiseaseImageFile) {
    if (!file?.buffer?.length) this.invalid('Select a leaf image to analyze');
    if (file.buffer.length > this.maxBytes)
      this.invalid(`Image must be smaller than ${Math.floor(this.maxBytes / 1024 / 1024)} MB`);
    const definition = imageTypes.get(file.mimetype.toLowerCase());
    if (!definition?.signature(file.buffer))
      this.invalid('Upload a valid JPEG, PNG, or WebP image');
    const dimensions = imageDimensions(file.buffer, file.mimetype);
    if (!dimensions || dimensions.width < 64 || dimensions.height < 64)
      this.invalid('Image is corrupt or too small to analyze');
    return { ...dimensions, mimeType: file.mimetype.toLowerCase(), sizeBytes: file.buffer.length };
  }

  async store(organizationId: string, file: DiseaseImageFile) {
    const definition = imageTypes.get(file.mimetype.toLowerCase());
    if (!definition) this.invalid('Unsupported image type');
    const key = `${organizationId}/${randomUUID()}${definition.extension}`;
    const target = this.path(key);
    await mkdir(resolve(this.root, organizationId), { recursive: true });
    await writeFile(target, file.buffer, { flag: 'wx' });
    return key;
  }

  read(storageKey: string) {
    return readFile(this.path(storageKey));
  }

  async remove(storageKey: string) {
    try {
      await unlink(this.path(storageKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private path(storageKey: string) {
    const target = resolve(this.root, storageKey);
    const pathFromRoot = relative(this.root, target);
    if (!pathFromRoot || pathFromRoot.startsWith('..') || resolve(target) !== target)
      this.invalid('Invalid disease image storage key');
    return target;
  }

  private invalid(message: string): never {
    throw new ApiException(message, 'DISEASE_IMAGE_INVALID', HttpStatus.BAD_REQUEST);
  }
}

function jpeg(data: Buffer) {
  return data.length > 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
}
function png(data: Buffer) {
  return (
    data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  );
}
function webp(data: Buffer) {
  return (
    data.length >= 30 &&
    data.toString('ascii', 0, 4) === 'RIFF' &&
    data.toString('ascii', 8, 12) === 'WEBP'
  );
}

function imageDimensions(data: Buffer, mimeType: string) {
  if (mimeType === 'image/png' && png(data))
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (mimeType === 'image/jpeg' && jpeg(data)) return jpegDimensions(data);
  if (mimeType === 'image/webp' && webp(data)) return webpDimensions(data);
  return null;
}

function jpegDimensions(data: Buffer) {
  let offset = 2;
  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) return null;
    const marker = data.readUInt8(offset + 1);
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9) continue;
    const length = data.readUInt16BE(offset);
    if (length < 2 || offset + length > data.length) return null;
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    )
      return { width: data.readUInt16BE(offset + 5), height: data.readUInt16BE(offset + 3) };
    offset += length;
  }
  return null;
}

function webpDimensions(data: Buffer) {
  const kind = data.toString('ascii', 12, 16);
  if (kind === 'VP8X')
    return {
      width: 1 + data.readUIntLE(24, 3),
      height: 1 + data.readUIntLE(27, 3),
    };
  if (kind === 'VP8 ' && data.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a])))
    return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L' && data[20] === 0x2f) {
    const b1 = data.readUInt8(21);
    const b2 = data.readUInt8(22);
    const b3 = data.readUInt8(23);
    const b4 = data.readUInt8(24);
    return {
      width: 1 + b1 + ((b2 & 0x3f) << 8),
      height: 1 + (b2 >> 6) + (b3 << 2) + ((b4 & 0x0f) << 10),
    };
  }
  return null;
}
