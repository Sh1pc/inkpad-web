import { describe, expect, it } from 'vitest';
import { marksFor, seekFor, LEAD_MS } from '../src/lecture/marks';
import { formatDuration } from '../src/lecture/format';
import { micErrorMessage, pickMimeType } from '../src/lecture/recorder';
import { MemoryStore } from '../src/storage/fileStore';
import { NotebookRepository } from '../src/storage/repository';
import type { Recording } from '../src/model/types';
import { point, stroke } from './helpers';

const START = 1_700_000_000_000;
const at = (ms: number) => [point(0, 0)].map((p) => ({ ...p, t: START + ms }));

describe('stroke time marks', () => {
  it('stamps each stroke with the time of its first point, relative to the recording start', () => {
    const marks = marksFor([stroke('1', at(1500)), stroke('2', at(9000))], START);
    expect(marks).toEqual({ '1': 1500, '2': 9000 });
  });

  it('clamps strokes started before the recording and skips empty ones', () => {
    const empty = { ...stroke('3'), points: [] };
    expect(marksFor([stroke('1', at(-300)), empty], START)).toEqual({ '1': 0 });
  });

  it('seeks to two seconds before the stroke, never before the start', () => {
    const rec: Recording = { id: 'r', file: 'a.mp4', startedAt: 0, durationMs: 60_000, marks: { '5': 10_000, '6': 1_000 } };
    expect(seekFor([rec], '5')).toEqual({ recording: rec, offsetMs: 10_000 - LEAD_MS });
    expect(seekFor([rec], '6')?.offsetMs).toBe(0);
    expect(seekFor([rec], '404')).toBeNull();
  });

  it('uses the latest recording that heard the stroke', () => {
    const older: Recording = { id: 'o', file: 'o.mp4', startedAt: 0, durationMs: 1, marks: { '5': 1000 } };
    const newer: Recording = { id: 'n', file: 'n.mp4', startedAt: 1, durationMs: 1, marks: { '5': 8000 } };
    expect(seekFor([older, newer], '5')?.recording.id).toBe('n');
  });
});

describe('recording helpers', () => {
  it('prefers audio/mp4 (iOS Safari) and falls back to webm', () => {
    expect(pickMimeType(() => true)).toBe('audio/mp4');
    expect(pickMimeType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus');
    expect(pickMimeType(() => false)).toBeNull();
  });

  it('explains a denied microphone in Russian', () => {
    const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    expect(micErrorMessage(denied)).toMatch(/Нет доступа к микрофону/);
    expect(micErrorMessage(new Error('unsupported'))).toMatch(/HTTPS/);
  });

  it('formats durations as m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(75_400)).toBe('1:15');
  });
});

describe('deleting a recording', () => {
  const recording = (id: string, file: string): Recording => ({ id, file, startedAt: START, durationMs: 4000, marks: { '1': 500 } });

  it('removes the entry and its audio but keeps the strokes', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const nb = await repo.createNotebook('Физика', 'LINED');
    const pageId = nb.pageIds[0]!;
    await repo.addRecording(nb.id, recording('r1', 'r1.mp4'), new Uint8Array([1, 2, 3]));
    expect(await repo.readAsset('r1.mp4')).toEqual(new Uint8Array([1, 2, 3]));

    await repo.deleteRecording(nb.id, 'r1');

    expect(repo.notebook(nb.id)!.recordings).toEqual([]);
    expect(await repo.readAsset('r1.mp4')).toBeNull();
    expect(await store.read(`pages/${pageId}.inkp`)).not.toBeNull();
  });

  it('keeps the audio file while another notebook still refers to it', async () => {
    const repo = new NotebookRepository(new MemoryStore());
    const a = await repo.createNotebook('A', 'LINED');
    const b = await repo.createNotebook('B', 'LINED');
    await repo.addRecording(a.id, recording('x', 'shared.mp4'), new Uint8Array([9]));
    await repo.addRecording(b.id, recording('y', 'shared.mp4'), new Uint8Array([9]));

    await repo.deleteRecording(a.id, 'x');

    expect(await repo.readAsset('shared.mp4')).toEqual(new Uint8Array([9]));
    expect(repo.notebook(b.id)!.recordings.map((r) => r.id)).toEqual(['y']);
  });
});
