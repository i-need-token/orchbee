import type { FileContent, FileError, FileResult } from '../file-session';
import { fileBlob } from './file-blob';
import { mediaPreviewMimeType } from './media-preview-mime-type';

/** The most a preview reads once the person opens a larger file anyway: it holds the whole file. */
const LIFTED_LIMIT = 2 * 1024 * 1024 * 1024;

export type MediaPreviewDocumentState =
	| { readonly error: FileError; readonly kind: 'error' }
	| { readonly kind: 'loading' }
	/** The file's bytes at an address of the page's own, which this state alone keeps. */
	| { readonly kind: 'media'; readonly source: string }
	/** Larger than the limit; `lifted` once the file was opened anyway and still is. */
	| { readonly kind: 'too-large'; readonly lifted: boolean; readonly size: number | null };

interface MediaPreviewDocumentOptions {
	/** The most bytes read before the person is asked. */
	readonly limit: number;
	/** The file's path, whose extension names its media type. */
	readonly path: string;
	/** Reads the whole file as bytes, or refuses it as too large for `limit`. */
	readonly read: (limit: number, signal: AbortSignal) => Promise<FileResult<FileContent>>;
	/** The file's size now; null where it cannot be told. */
	readonly size: (signal: AbortSignal) => Promise<number | null>;
}

const FAILED: MediaPreviewDocumentState = { error: { code: 'failed' }, kind: 'error' };

/**
 * One video or PDF file's content for its preview, as a `blob:` address, which the player and the
 * PDF viewer read in pieces. A reload gives it another address and lets the old one go, and keeps the
 * shown one when its read fails, as the image preview does while a file is being written, unless no
 * terminal serves the file here any more.
 */
export class MediaPreviewDocument {
	/** No preview creates the file it shows. */
	public readonly creatable = false;
	private controller: AbortController | null = null;
	private disposed = false;
	private limit: number;
	private readonly listeners = new Set<() => void>();
	private readonly mimeType: string;
	private readonly options: MediaPreviewDocumentOptions;
	private state: MediaPreviewDocumentState = { kind: 'loading' };

	public constructor(options: MediaPreviewDocumentOptions) {
		this.limit = options.limit;
		this.options = options;
		this.mimeType = mediaPreviewMimeType(options.path) ?? 'application/octet-stream';
		this.load();
	}

	public readonly getState = (): MediaPreviewDocumentState => this.state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.controller?.abort();
		this.controller = null;
		this.letGo();
		this.listeners.clear();
	}

	/** Open Anyway: reads a file that was refused as too large. */
	public openAnyway(): void {
		if (this.state.kind !== 'too-large' || this.state.lifted) return;
		this.limit = LIFTED_LIMIT;
		this.load();
	}

	/** Reads the file again after it changed on disk. */
	public reload(): void {
		if (!this.disposed) this.load();
	}

	/** Try Again after a failed read. */
	public retry(): void {
		if (this.state.kind === 'error') this.load();
	}

	private load(): void {
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		if (this.state.kind !== 'media') this.update({ kind: 'loading' });
		void this.read(controller.signal).then((next) => {
			if (this.disposed || this.controller !== controller) {
				if (next.kind === 'media') URL.revokeObjectURL(next.source);
				return;
			}
			this.controller = null;
			const keeps = next.kind === 'error' && next.error.code !== 'terminal-closed';
			if (keeps && this.state.kind === 'media') return;
			this.letGo();
			this.update(next);
		});
	}

	private async read(signal: AbortSignal): Promise<MediaPreviewDocumentState> {
		try {
			const result = await this.options.read(this.limit, signal);
			if (result.kind === 'error') {
				return result.error.code === 'too-large'
					? {
							kind: 'too-large',
							lifted: this.limit === LIFTED_LIMIT,
							size: await this.options.size(signal),
						}
					: { error: result.error, kind: 'error' };
			}
			if (result.value.kind !== 'bytes') return FAILED;
			const source = URL.createObjectURL(fileBlob(result.value.bytes, this.mimeType));
			return { kind: 'media', source };
		} catch {
			return FAILED;
		}
	}

	/** Gives back the shown content's address, as the next one takes its place or its preview goes. */
	private letGo(): void {
		if (this.state.kind === 'media') URL.revokeObjectURL(this.state.source);
	}

	private update(next: MediaPreviewDocumentState): void {
		this.state = next;
		for (const listener of this.listeners) listener();
	}
}
