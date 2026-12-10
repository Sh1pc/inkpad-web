/** Linking strokes to lecture time. Pure: no DOM, no storage. Port of document/audio/RecordingSync.kt. */
import type { Recording, Stroke } from '../model/types';

/** Playback starts this long before the tapped stroke was drawn, so the sentence is heard from its beginning. */
export const LEAD_MS = 2000;

/** Stroke id → ms into the recording. Strokes carry `t` in epoch ms, the same clock as `startedAt`. */
export function marksFor(strokes: readonly Stroke[], startedAt: number): Record<string, number> {
  const marks: Record<string, number> = {};
  for (const s of strokes) {
    const first = s.points[0];
    if (first) marks[s.id] = Math.max(0, first.t - startedAt);
  }
  return marks;
}

/** The latest recording that heard this stroke, and where playback should start in it. */
export function seekFor(recordings: readonly Recording[], strokeId: string): { recording: Recording; offsetMs: number } | null {
  for (let i = recordings.length - 1; i >= 0; i--) {
    const recording = recordings[i]!;
    const at = recording.marks[strokeId];
    if (at !== undefined) return { recording, offsetMs: Math.max(0, at - LEAD_MS) };
  }
  return null;
}
