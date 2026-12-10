/** Hands files to the system: share sheet, or download when sharing files is not possible. */
export type ShareResult = 'shared' | 'cancelled' | 'needs-tap' | 'unsupported';

export async function shareFiles(files: File[], text?: string): Promise<ShareResult> {
  if (!navigator.canShare?.({ files })) return 'unsupported';
  try {
    await navigator.share(text ? { files, text } : { files });
    return 'shared';
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'AbortError') return 'cancelled';
    // Safari only shares right after a tap; preparing the file may have taken too long
    if (name === 'NotAllowedError') return 'needs-tap';
    throw error;
  }
}

export function downloadFiles(files: readonly File[]): void {
  for (const file of files) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
}
