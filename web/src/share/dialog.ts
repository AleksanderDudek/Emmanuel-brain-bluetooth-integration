/**
 * The share dialog (DESIGN.md §18): one `<dialog>` for a session's score, a game, an achievement and the app itself.
 * Quickest first: the link row (the system sheet, WhatsApp, Messenger, Telegram, Facebook, X, LinkedIn, e-mail, copy),
 * then the picture or film with its format (post 4:5 · story 9:16), its caption, one button that hands the file and
 * the caption to the system sheet, and the downloads.
 *
 * The file is made or fetched when the dialog opens — never on the tap, which Safari needs fresh to open the sheet —
 * and kept for the page's life.  Film → still image (stalled, failed, refused by `canShare`, Data Saver) → caption.
 * A browser that cannot share files never downloads a film: it plays it from the server and offers the downloads.
 */
import { lang } from '../i18n';
import { t } from '../i18n/share';
import { coarsePointer } from '../arcade/kit/mobile';
import { h, icon, toast } from '../ui/dom';
import {
  APP_ONLY_TARGETS, fitCaption, SHARE_TARGETS, shareTargetUrl, siteLink,
  type Caption, type CaptionParts, type ShareFormat, type ShareKind, type ShareTarget,
} from './caption';
import { canShareFiles, copyText, download, fetchFile, hasNativeShare, mayShareFiles, nativeShare, prefersReducedData } from './web-share';

/** Where a format's picture comes from: drawn on the device, or a film (with a still image behind it) on the server. */
export interface FormatMedia {
  /** a film's URL (same origin); absent: a picture only */
  video?: string;
  /** the still image: a URL, or drawn on the device */
  image: string | (() => Promise<Blob>);
  /** shown before a film plays */
  poster?: string;
}

export interface ShareRequest {
  kind: ShareKind;
  /** identifies the media for the page's cache ("app", "game:latarnik:pl", "score:<result id>") */
  key: string;
  title: string;
  lead: string;
  caption: Omit<CaptionParts, 'format' | 'lang' | 'kind'>;
  /** the link's hash (a lobby, the focus training); none: the app */
  hash?: string;
  /** the formats offered, the first one shown first */
  formats: Partial<Record<ShareFormat, FormatMedia>>;
  /** file names without extension, e.g. "emmanuel-latarnik" */
  fileBase: string;
  /** a share went out (the sheet completed, or a link of the row was opened) */
  onShared?: () => void;
}

type Media =
  | { status: 'loading'; pct: number | null }
  | { status: 'ready'; kind: 'video' | 'image'; file: File | null; url: string; fellBack: boolean }
  | { status: 'none' };

const TARGET_ICON: Readonly<Record<ShareTarget, string>> = {
  whatsapp: 'whatsapp', messenger: 'messenger', telegram: 'telegram', facebook: 'facebook', x: 'x', linkedin: 'linkedin', email: 'mail',
};
const TARGET_NAME = (target: ShareTarget): string => (target === 'email' ? t('share.email') : {
  whatsapp: 'WhatsApp', messenger: 'Messenger', telegram: 'Telegram', facebook: 'Facebook', x: 'X', linkedin: 'LinkedIn',
}[target]);

/** Settled media per request key and format, for the page's life: reopening downloads and draws nothing twice. */
const settled = new Map<string, Media>();

const imageType = (url: string) => (url.endsWith('.png') ? 'image/png' : 'image/jpeg');

/** Get a format's picture or film ready to hand to `navigator.share`. */
async function prepare(m: FormatMedia, base: string, signal: AbortSignal, onPct: (pct: number | null) => void): Promise<Media> {
  const still = async (fellBack: boolean): Promise<Media> => {
    try {
      const file = typeof m.image === 'string'
        ? await fetchFile(m.image, `${base}.jpg`, imageType(m.image), signal, () => {})
        : new File([await m.image()], `${base}.jpg`, { type: 'image/jpeg' });
      return { status: 'ready', kind: 'image', file, url: URL.createObjectURL(file), fellBack };
    } catch (e) {
      if (signal.aborted) throw e;
      return { status: 'none' };
    }
  };
  if (!m.video) return still(false);
  // a browser that cannot share files plays the film from the server and downloads it on request
  if (!mayShareFiles()) return { status: 'ready', kind: 'video', file: null, url: m.video, fellBack: false };
  if (prefersReducedData()) return still(false);
  try {
    const file = await fetchFile(m.video, `${base}.mp4`, 'video/mp4', signal, onPct);
    if (canShareFiles([file])) return { status: 'ready', kind: 'video', file, url: URL.createObjectURL(file), fellBack: false };
  } catch (e) {
    if (signal.aborted) throw e;
  }
  return still(true);
}

export class ShareDialog {
  private readonly dlg: HTMLDialogElement;
  private req: ShareRequest | null = null;
  private format: ShareFormat = 'post';
  private abort: AbortController | null = null;
  /** object URLs of media not kept in the cache: let go of when the dialog closes */
  private passing: string[] = [];
  private media: Media = { status: 'loading', pct: null };

  constructor() {
    this.dlg = h('dialog', { class: 'share-dialog', 'aria-labelledby': 'shareTitle' });
    this.dlg.addEventListener('close', () => this.cleanup());
    // a tap on the backdrop closes it (the dialog's own box stops the click)
    this.dlg.addEventListener('click', e => { if (e.target === this.dlg) this.dlg.close(); });
    document.body.append(this.dlg);
  }

  get isOpen(): boolean { return this.dlg.open; }

  open(req: ShareRequest): void {
    this.req = req;
    const formats = Object.keys(req.formats) as ShareFormat[];
    this.format = formats[0] ?? 'post';
    this.render();
    if (!this.dlg.open) this.dlg.showModal();
    this.load();
  }

  close(): void { if (this.dlg.open) this.dlg.close(); }

  private cleanup(): void {
    // a download cut short starts afresh next time; a finished one stays cached
    this.abort?.abort();
    this.abort = null;
    this.dlg.querySelector('video')?.pause();
    for (const u of this.passing.splice(0)) URL.revokeObjectURL(u);
  }

  private caption(format = this.format): Caption {
    const r = this.req!;
    return fitCaption({ ...r.caption, kind: r.kind, format, lang }, siteLink(r.hash));
  }

  private cacheKey(): string { return `${this.req!.key}|${this.format}|${lang}`; }

  private load(): void {
    const r = this.req!, m = r.formats[this.format];
    this.abort?.abort();
    const key = this.cacheKey();
    const known = settled.get(key);
    if (known) {
      this.media = known;
      this.renderMedia();
      return;
    }
    if (!m) {
      this.media = { status: 'none' };
      this.renderMedia();
      return;
    }
    const ctl = new AbortController();
    this.abort = ctl;
    this.media = { status: 'loading', pct: m.video && mayShareFiles() ? 0 : null };
    this.renderMedia();
    void prepare(m, `${r.fileBase}-${this.format}`, ctl.signal, pct => {
      if (ctl.signal.aborted) return;
      this.media = { status: 'loading', pct };
      this.renderGo();
    }).then(res => {
      if (ctl.signal.aborted) return;
      // only what came out whole is kept: a stalled film or a failed picture is tried again at the next opening
      if (res.status === 'ready' && !res.fellBack) settled.set(key, res);
      else if (res.status === 'ready' && res.url.startsWith('blob:')) this.passing.push(res.url);
      if (this.cacheKey() !== key) return;
      this.media = res;
      this.renderMedia();
    }, () => { /* aborted: the dialog closed or the format changed */ });
  }

  // ── the DOM ──────────────────────────────────────────────────────

  private render(): void {
    const r = this.req!;
    const formats = Object.keys(r.formats) as ShareFormat[];
    const anyVideo = formats.some(f => r.formats[f]?.video);
    const touch = coarsePointer();
    const targets = SHARE_TARGETS.filter(x => touch || !APP_ONLY_TARGETS.includes(x));
    const link = (target: ShareTarget) => h('a', {
      class: 'share-target', href: '#', 'data-target': target, target: '_blank', rel: 'noopener noreferrer',
      'aria-label': t('share.targetAria', { name: TARGET_NAME(target) }),
      on: {
        click: (e: Event) => {
          // the caption of the format in view, built at the tap (the link row has no format of its own)
          const a = e.currentTarget as HTMLAnchorElement;
          a.href = shareTargetUrl(target, this.caption(), t('share.subject'));
          if (target === 'messenger' || target === 'email') a.removeAttribute('target');
          this.shared();
        },
      },
    }, icon(TARGET_ICON[target]), h('span', null, TARGET_NAME(target)));
    const more = hasNativeShare() ? h('button', {
      class: 'share-target', type: 'button', 'data-target': 'more',
      on: { click: () => void this.shareText() },
    }, icon('share'), h('span', null, t('share.more'))) : null;
    const copy = h('button', {
      class: 'share-target', type: 'button', 'data-target': 'copy',
      on: { click: () => void this.copy() },
    }, icon('copy'), h('span', null, t('share.copy')));
    const formatSwitch = formats.length > 1 ? h('div', { class: 'seg share-formats', role: 'radiogroup', 'aria-label': t('share.formats') },
      formats.map(f => h('button', {
        class: 'btn', type: 'button', role: 'radio', 'aria-checked': String(f === this.format), 'data-format': f,
        on: { click: () => this.setFormat(f) },
      }, h('b', null, t(f === 'post' ? 'share.post' : 'share.story')), h('small', null, t(f === 'post' ? 'share.postHint' : 'share.storyHint'))))) : null;
    this.dlg.replaceChildren(h('div', { class: 'share-box' },
      h('header', { class: 'share-head' },
        h('h2', { id: 'shareTitle' }, r.title),
        h('button', { class: 'btn ghost icon-btn share-close', type: 'button', 'aria-label': t('share.close'), on: { click: () => this.close() } }, icon('close'))),
      h('p', { class: 'muted share-lead' }, r.lead),
      h('p', { class: 'share-sub' }, t('share.link')),
      h('div', { class: 'share-targets' }, more, targets.map(link), copy),
      h('p', { class: 'share-sub' }, t(anyVideo ? 'share.media.video' : 'share.media.image')),
      formatSwitch,
      h('div', { class: 'share-media' },
        h('div', { class: 'share-preview', 'data-format': this.format }),
        h('div', { class: 'share-side' },
          h('label', { class: 'share-caption-label', for: 'shareCaption' }, t('share.caption')),
          h('textarea', { class: 'share-caption', id: 'shareCaption', rows: '4', readonly: '' }),
          h('p', { class: 'muted share-note', hidden: '' }))),
      h('button', { class: 'btn primary big share-go', type: 'button', on: { click: () => void this.go() } }),
      h('div', { class: 'share-downloads' })));
    this.renderMedia();
  }

  private setFormat(f: ShareFormat): void {
    if (f === this.format) return;
    this.format = f;
    this.dlg.querySelectorAll<HTMLButtonElement>('.share-formats [data-format]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.format === f)));
    this.load();
  }

  private renderMedia(): void {
    const box = this.dlg.querySelector<HTMLElement>('.share-preview');
    if (!box || !this.req) return;
    box.dataset.format = this.format;
    const m = this.req.formats[this.format];
    const media = this.media;
    let el: HTMLElement | null = null;
    if (media.status === 'ready' && media.kind === 'video') {
      const v = h('video', { src: media.url, muted: '', loop: '', playsinline: '', autoplay: '', preload: 'metadata', poster: m?.poster ?? null, 'aria-hidden': 'true' });
      v.muted = true;
      el = v;
    } else if (media.status === 'ready') el = h('img', { src: media.url, alt: '' });
    // until the film is in hand: its poster (a URL), never a second download of the film
    else if (m?.poster) el = h('img', { src: m.poster, alt: '' });
    box.replaceChildren(...(el ? [el] : []));
    if (media.status === 'loading') box.append(h('div', { class: 'share-spin', 'aria-hidden': 'true' }));
    const cap = this.caption();
    const ta = this.dlg.querySelector<HTMLTextAreaElement>('.share-caption');
    if (ta) ta.value = cap.text;
    const note = this.dlg.querySelector<HTMLElement>('.share-note');
    if (note) {
      const lines = [media.status === 'ready' && media.fellBack ? t('share.fellBack') : '', this.format === 'story' ? t('share.storyNote') : ''].filter(Boolean);
      note.textContent = lines.join(' ');
      note.hidden = !lines.length;
    }
    this.renderGo();
    this.renderDownloads();
  }

  private renderGo(): void {
    const btn = this.dlg.querySelector<HTMLButtonElement>('.share-go');
    if (!btn) return;
    const m = this.media;
    let label: string, busy = false;
    if (m.status === 'loading') {
      busy = true;
      label = m.pct !== null && this.req?.formats[this.format]?.video ? t('share.preparingVideo', { pct: `${m.pct} %` }) : t('share.preparing');
    } else if (m.status === 'ready' && m.file && canShareFiles([m.file])) label = t(m.kind === 'video' ? 'share.go.video' : 'share.go.image');
    else if (hasNativeShare()) label = t('share.go.text');
    else label = t('share.copyCaption');
    btn.replaceChildren(icon(hasNativeShare() ? 'share' : 'copy'), h('span', null, label));
    btn.disabled = busy;
    btn.setAttribute('aria-busy', String(busy));
  }

  private renderDownloads(): void {
    const box = this.dlg.querySelector<HTMLElement>('.share-downloads');
    if (!box || !this.req) return;
    const m = this.media, fm = this.req.formats[this.format], base = `${this.req.fileBase}-${this.format}`;
    const kids: HTMLElement[] = [];
    if (fm?.video) {
      kids.push(h('button', { class: 'btn ghost', type: 'button', on: { click: () => {
        if (m.status === 'ready' && m.kind === 'video' && m.file) download(m.file, `${base}.mp4`);
        else this.downloadUrl(fm.video!, `${base}.mp4`);
      } } }, icon('download'), t('share.download.video')));
    }
    kids.push(h('button', { class: 'btn ghost', type: 'button', on: { click: () => void this.downloadImage() } }, icon('download'), t('share.download.image')));
    if (hasNativeShare()) kids.push(h('button', { class: 'btn ghost', type: 'button', on: { click: () => void this.copy() } }, icon('copy'), t('share.copyCaption')));
    box.replaceChildren(...kids);
  }

  private downloadUrl(url: string, name: string): void {
    const a = h('a', { href: url, download: name, rel: 'noopener' });
    document.body.append(a);
    a.click();
    a.remove();
  }

  private async downloadImage(): Promise<void> {
    const m = this.media, fm = this.req?.formats[this.format];
    const name = `${this.req!.fileBase}-${this.format}.jpg`;
    if (m.status === 'ready' && m.kind === 'image' && m.file) return download(m.file, name);
    if (!fm) return;
    if (typeof fm.image === 'string') return this.downloadUrl(fm.image, name);
    try {
      download(await fm.image(), name);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), true);
    }
  }

  // ── sharing ──────────────────────────────────────────────────────

  private shared(): void {
    this.req?.onShared?.();
  }

  private async copy(): Promise<void> {
    toast(t(await copyText(this.caption().text) ? 'share.copied' : 'share.copyFail'), false);
  }

  /** "Więcej": the system sheet with the words and the link, no file. */
  private async shareText(): Promise<void> {
    const c = this.caption();
    const out = await nativeShare({ title: 'Emmanuel', text: [c.lead, c.tags.join(' ')].filter(Boolean).join(' '), url: c.url });
    if (out === 'shared') this.shared();
    else if (out === 'failed') toast(t('share.failed'), true);
  }

  /** The big button: the file with its caption through the system sheet, else the words, else the clipboard. */
  private async go(): Promise<void> {
    const m = this.media, c = this.caption();
    if (m.status === 'ready' && m.file && canShareFiles([m.file])) {
      // Instagram and TikTok drop text that comes with a file: the caption waits on the clipboard.  Both start in the
      // tap's own turn: awaiting the clipboard first could spend the tap's activation (Safari) before the sheet opens
      const copying = copyText(c.text);
      const sharing = nativeShare({ files: [m.file], text: c.text, title: 'Emmanuel' });
      const [copied, out] = await Promise.all([copying, sharing]);
      if (out === 'shared') {
        this.shared();
        if (copied) toast(t('share.captionCopied'));
      } else if (out === 'failed') toast(t('share.failed'), true);
      return;
    }
    if (hasNativeShare()) return this.shareText();
    return this.copy();
  }
}

/** Test seam: forget the settled media. */
export function resetShareCache(): void { settled.clear(); }
