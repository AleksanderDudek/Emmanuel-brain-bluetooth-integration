/**
 * Thin wrappers over the browser's share sheet, clipboard and downloads (DESIGN.md §18).  Every function degrades
 * instead of throwing: sharing is a convenience, and a browser without it gets the link row, the copy and the download.
 * The file fetcher reads a film chunk by chunk with a stall timer and reports progress, so the dialog can have the File
 * in hand before the tap (Safari opens the sheet only while the tap's activation is fresh).
 */

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported' | 'failed';

export const hasNativeShare = (): boolean => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/** Whether this browser could share files at all: checked before a film is downloaded for nothing. */
export const mayShareFiles = (): boolean => hasNativeShare() && typeof navigator.canShare === 'function';

export function canShareFiles(files: File[]): boolean {
  if (!mayShareFiles()) return false;
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

export async function nativeShare(data: ShareData): Promise<ShareOutcome> {
  if (!hasNativeShare()) return 'unsupported';
  try {
    await navigator.share(data);
    return 'shared';
  } catch (e) {
    // AbortError: the sheet was closed — not a failure worth a toast
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/** The async clipboard where it is allowed, else the old textarea path (older iOS, http previews). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // the legacy path below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Data Saver ("Lite mode", Chromium only): the still image instead of a film, without a notice. */
export function prefersReducedData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/** Save a file the way a link with `download` does. */
export function download(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** A download that delivers no bytes for this long is given up on (a stall, not a total). */
export const STALL_MS = 10_000;

/**
 * Fetch a file with progress (0–99, null when the size is unknown).  Every chunk re-arms the stall timer, so a slow but
 * steady connection still gets the film; `signal` cancels it (the dialog closed).
 */
export async function fetchFile(url: string, name: string, type: string, signal: AbortSignal, onProgress: (pct: number | null) => void): Promise<File> {
  // the fetch's own controller: the caller's abort and the stall timer both pull it (no AbortSignal.any, which
  // Safari before 17.4 lacks; the caller tells the two apart by its own signal.aborted)
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  if (signal.aborted) ctl.abort();
  else signal.addEventListener('abort', onAbort, { once: true });
  let timer = setTimeout(() => ctl.abort(), STALL_MS);
  const rearm = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), STALL_MS); };
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length')) || 0;
    if (!res.body) return new File([await res.blob()], name, { type });
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      rearm();
      onProgress(total ? Math.min(99, Math.round((got / total) * 100)) : null);
    }
    return new File(chunks as BlobPart[], name, { type });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
  }
}
