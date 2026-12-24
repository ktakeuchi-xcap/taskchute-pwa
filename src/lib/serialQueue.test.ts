import { describe, expect, it } from 'vitest';
import { createKeyedSerialQueue, createSerialQueue } from './serialQueue';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('createSerialQueue', () => {
  it('runs jobs one at a time in order, even when an earlier one is slower', async () => {
    const run = createSerialQueue();
    const log: string[] = [];
    await Promise.all([
      run(async () => {
        log.push('a:start');
        await sleep(20);
        log.push('a:end');
      }),
      run(async () => {
        log.push('b:start');
        log.push('b:end');
      }),
    ]);
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end']);
  });

  it('keeps going after a failed job, and passes its error to that caller only', async () => {
    const run = createSerialQueue();
    const a = run(async () => {
      throw new Error('boom');
    });
    const b = run(async () => 'ok');
    await expect(a).rejects.toThrow('boom');
    await expect(b).resolves.toBe('ok');
  });
});

describe('createKeyedSerialQueue', () => {
  it('orders jobs of one key, and lets other keys run alongside', async () => {
    const run = createKeyedSerialQueue();
    const log: string[] = [];
    await Promise.all([
      run('x', async () => {
        await sleep(20);
        log.push('x1');
      }),
      run('x', async () => {
        log.push('x2');
      }),
      run('y', async () => {
        log.push('y1');
      }),
    ]);
    expect(log).toEqual(['y1', 'x1', 'x2']);
  });
});
