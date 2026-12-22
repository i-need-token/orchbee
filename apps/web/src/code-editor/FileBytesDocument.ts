import type { FileContent, FileResult } from '../file-session';

export type FileBytesDocumentState =
	| { readonly bytes: Uint8Array; readonly kind: 'bytes' }
	| { readonly kind: 'loading' }
	/** There is no such file, or it may not or could not be read. */
	| { readonly kind: 'missing' };

interface FileBytesDocumentOptions {
	/** Reads the whole file as bytes. */
	readonly read: (signal: AbortSignal) => Promise<FileResult<FileContent>>;
}

const MISSING: FileBytesDocumentState = { kind: 'missing' };
/** No terminal serves the file here any more, so the bytes read before give way too. */
const UNSERVED: FileBytesDocumentState = { kind: 'missing' };

/**
 * The bytes of one file that another file's preview takes in, such as a page's stylesheet. A reload
 * keeps the bytes it has until the next ones are read, as a file being written reads badly for a while.
 */
export class FileBytesDocument {
	private controller: AbortController | null = null;
	private disposed = false;
	private readonly listeners = new Set<() => void>();
	private readonly options: FileBytesDocumentOptions;
	private state: FileBytesDocumentState = { kind: 'loading' };

	public constructor(options: FileBytesDocumentOptions) {
		this.options = options;
		this.reload();
	}

	public readonly getState = (): FileBytesDocumentState => this.state;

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
		this.listeners.clear();
	}

	/** Reads the file again after it changed on disk. */
	public reload(): void {
		if (this.disposed) return;
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		void this.read(controller.signal).then((next) => {
			if (this.disposed || this.controller !== controller) return;
			this.controller = null;
			if (next === MISSING && this.state.kind === 'bytes') return;
			this.state = next;
			for (const listener of this.listeners) listener();
		});
	}

	private async read(signal: AbortSignal): Promise<FileBytesDocumentState> {
		try {
			const result = await this.options.read(signal);
			if (result.kind === 'error') {
				return result.error.code === 'terminal-closed' ? UNSERVED : MISSING;
			}
			if (result.value.kind !== 'bytes') return MISSING;
			return { bytes: result.value.bytes, kind: 'bytes' };
		} catch {
			return MISSING;
		}
	}
}
