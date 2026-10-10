import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ApiException } from '../../../common/exceptions/api.exception';

const allowed = new Map([
  [
    'image/jpeg',
    {
      extension: '.jpg',
      signature: (data: Buffer) => data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
    },
  ],
  [
    'image/png',
    {
      extension: '.png',
      signature: (data: Buffer) =>
        data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    },
  ],
  [
    'application/pdf',
    { extension: '.pdf', signature: (data: Buffer) => data.subarray(0, 4).toString() === '%PDF' },
  ],
]);

@Injectable()
export class FinancialStorageService {
  private readonly root: string;

  constructor(config: ConfigService) {
    this.root = resolve(
      config.get<string>('ACCOUNTING_STORAGE_PATH') ?? '.data/accounting-attachments',
    );
  }

  async store(organizationId: string, mimeType: string, contentBase64: string) {
    const definition = allowed.get(mimeType);
    if (!definition) this.invalid('Unsupported attachment type');
    let content: Buffer;
    try {
      content = Buffer.from(contentBase64, 'base64');
    } catch {
      this.invalid('Attachment content is not valid base64');
    }
    if (!content.length || content.length > 5 * 1024 * 1024)
      this.invalid('Attachment must be between 1 byte and 5 MB');
    if (!definition.signature(content)) this.invalid('Attachment content does not match MIME type');
    const key = `${organizationId}/${randomUUID()}${definition.extension}`;
    const target = this.path(key);
    await mkdir(resolve(this.root, organizationId), { recursive: true });
    await writeFile(target, content, { flag: 'wx' });
    return { storageKey: key, sizeBytes: content.length };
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
    if (!target.startsWith(`${this.root}\\`) && !target.startsWith(`${this.root}/`))
      this.invalid('Invalid attachment storage key');
    return target;
  }

  private invalid(message: string): never {
    throw new ApiException(message, 'FINANCIAL_ATTACHMENT_INVALID', HttpStatus.BAD_REQUEST);
  }
}
