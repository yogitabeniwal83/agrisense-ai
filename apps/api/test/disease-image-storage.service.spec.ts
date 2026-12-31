import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DiseaseImageStorageService } from '../src/modules/disease-detections/storage/disease-image-storage.service';

describe('DiseaseImageStorageService', () => {
  let root: string;
  let storage: DiseaseImageStorageService;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'agrisense-disease-'));
    storage = new DiseaseImageStorageService(
      new ConfigService({ disease: { storagePath: root, maxImageBytes: 1024 } }),
    );
  });

  afterEach(async () => rm(root, { recursive: true, force: true }));

  it('validates dimensions and stores a private PNG key', async () => {
    const png = Buffer.alloc(24);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
    png.writeUInt32BE(320, 16);
    png.writeUInt32BE(240, 20);
    const file = { buffer: png, mimetype: 'image/png', originalname: 'leaf.png', size: png.length };

    expect(storage.validate(file)).toEqual(
      expect.objectContaining({ width: 320, height: 240, mimeType: 'image/png' }),
    );
    const key = await storage.store('organization-a', file);
    expect(key).toMatch(/^organization-a\/[a-f0-9-]+\.png$/);
    await expect(storage.read(key)).resolves.toEqual(png);
  });

  it('rejects a MIME mismatch, tiny image, and path traversal', () => {
    const invalid = {
      buffer: Buffer.from('bad'),
      mimetype: 'image/png',
      originalname: 'x.png',
      size: 3,
    };
    expect(() => storage.validate(invalid)).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'DISEASE_IMAGE_INVALID' }),
      }),
    );
    expect(() => storage.read('../outside.png')).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'DISEASE_IMAGE_INVALID' }),
      }),
    );
  });
});
