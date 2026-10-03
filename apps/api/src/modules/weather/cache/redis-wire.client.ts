import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createConnection } from 'node:net';

@Injectable()
export class RedisWireClient {
  constructor(private readonly config: ConfigService) {}

  get enabled() {
    return this.config.get<boolean>('redis.enabled') !== false;
  }

  async get(key: string) {
    if (!this.enabled) return null;
    const response = await this.execute(['GET', key]);
    return typeof response === 'string' ? response : null;
  }

  async set(key: string, value: string, ttlSeconds: number) {
    if (!this.enabled) return;
    await this.execute(['SET', key, value, 'EX', String(Math.max(1, ttlSeconds))]);
  }

  private execute(parts: string[]): Promise<string | number | null> {
    const host = this.config.get<string>('redis.host') ?? 'localhost';
    const port = this.config.get<number>('redis.port') ?? 6379;
    const timeoutMs = this.config.get<number>('redis.connectTimeoutMs') ?? 500;
    return new Promise((resolve, reject) => {
      const socket = createConnection({ host, port });
      let buffer = Buffer.alloc(0);
      let settled = false;
      const finish = (error?: Error, value?: string | number | null) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (error) reject(error);
        else resolve(value ?? null);
      };
      socket.setTimeout(timeoutMs, () => finish(new Error('Redis request timed out')));
      socket.once('error', (error) => finish(error));
      socket.once('connect', () => socket.write(encode(parts)));
      socket.on('data', (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        const parsed = parse(buffer);
        if (!parsed.complete) return;
        if (parsed.error) finish(parsed.error);
        else finish(undefined, parsed.value);
      });
    });
  }
}

function encode(parts: string[]) {
  return `*${parts.length}\r\n${parts
    .map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`)
    .join('')}`;
}

function parse(buffer: Buffer): {
  complete: boolean;
  value?: string | number | null;
  error?: Error;
} {
  if (!buffer.length) return { complete: false };
  const type = String.fromCharCode(buffer[0]!);
  const lineEnd = buffer.indexOf('\r\n');
  if (lineEnd < 0) return { complete: false };
  const line = buffer.subarray(1, lineEnd).toString('utf8');
  if (type === '+') return { complete: true, value: line };
  if (type === '-') return { complete: true, error: new Error(`Redis error: ${line}`) };
  if (type === ':') return { complete: true, value: Number(line) };
  if (type !== '$') return { complete: true, error: new Error('Unsupported Redis response') };
  const length = Number(line);
  if (length === -1) return { complete: true, value: null };
  const start = lineEnd + 2;
  if (buffer.length < start + length + 2) return { complete: false };
  return { complete: true, value: buffer.subarray(start, start + length).toString('utf8') };
}
