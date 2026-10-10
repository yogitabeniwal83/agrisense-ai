import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FinancialStorageService } from '../src/modules/accounting/storage/financial-storage.service';

describe('FinancialStorageService', () => {
  let root: string;
  let storage: FinancialStorageService;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'agrisense-accounting-'));
    storage = new FinancialStorageService(new ConfigService({ ACCOUNTING_STORAGE_PATH: root }));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('stores and reads a signature-validated private attachment', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const saved = await storage.store('organization-a', 'image/png', png.toString('base64'));

    expect(saved.storageKey).toMatch(/^organization-a\/[a-f0-9-]+\.png$/);
    await expect(storage.read(saved.storageKey)).resolves.toEqual(png);
    await storage.remove(saved.storageKey);
    await expect(storage.read(saved.storageKey)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects a MIME mismatch and unsafe storage key', async () => {
    await expect(
      storage.store(
        'organization-a',
        'application/pdf',
        Buffer.from('not a pdf').toString('base64'),
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'FINANCIAL_ATTACHMENT_INVALID' }),
    });
    expect(() => storage.read('../outside.pdf')).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'FINANCIAL_ATTACHMENT_INVALID' }),
      }),
    );
  });

  it('rejects attachments larger than five megabytes', async () => {
    const oversized = Buffer.concat([Buffer.from('%PDF'), Buffer.alloc(5 * 1024 * 1024)]);
    await expect(
      storage.store('organization-a', 'application/pdf', oversized.toString('base64')),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'FINANCIAL_ATTACHMENT_INVALID' }),
    });
  });
});
