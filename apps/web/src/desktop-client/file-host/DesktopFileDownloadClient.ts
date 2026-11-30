import type {
	DesktopDownloadFailure,
	DesktopDownloadStep,
	DesktopFileHostRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type {
	DesktopFileDownload,
	DesktopFileDownloads,
	FileError,
	FileExportFile,
	FileResult,
} from '../../file-session';

/** The page's end of the downloads Main writes, each step of which Main answers. */
export class DesktopFileDownloadClient implements DesktopFileDownloads {
	/** The save dialogs asked for and not yet answered, by download. */
	readonly #choosing = new Map<number, (chosen: boolean) => void>();
	#lastId = 0;
	readonly #post: (message: DesktopFileHostRendererMessage) => boolean;
	/** The steps Main has not answered, by number. */
	readonly #stepping = new Map<number, (failure: DesktopDownloadFailure | null) => void>();

	/** `post` sends Main a message, and says whether it could. */
	constructor(post: (message: DesktopFileHostRendererMessage) => boolean) {
		this.#post = post;
	}

	async choose(
		dialog: Parameters<DesktopFileDownloads['choose']>[0],
	): Promise<DesktopFileDownload | null> {
		const downloadId = this.#nextId();
		const chosen = await new Promise<boolean>((resolve) => {
			this.#choosing.set(downloadId, resolve);
			const asked = this.#post({
				...dialog,
				downloadId,
				type: 'desktop-file-host-download-requested',
			});
			if (!asked) this.answered(downloadId, false);
		});
		return chosen ? this.#download(downloadId) : null;
	}

	/** Takes Main's answer to a save dialog. */
	answered(downloadId: number, chosen: boolean): void {
		const answer = this.#choosing.get(downloadId);
		this.#choosing.delete(downloadId);
		answer?.(chosen);
	}

	/** Takes Main's answer to a step. */
	stepped(stepId: number, failure: DesktopDownloadFailure | null): void {
		const answer = this.#stepping.get(stepId);
		this.#stepping.delete(stepId);
		answer?.(failure);
	}

	/** Ends every download with the port. */
	dispose(): void {
		for (const answer of this.#choosing.values()) answer(false);
		this.#choosing.clear();
		for (const answer of this.#stepping.values()) answer('cancelled');
		this.#stepping.clear();
	}

	#nextId(): number {
		this.#lastId += 1;
		return this.#lastId;
	}

	#download(downloadId: number): DesktopFileDownload {
		const step = (taken: DesktopDownloadStep): Promise<FileError | null> =>
			this.#step(downloadId, taken);
		return {
			cancel: () => {
				this.#post({ downloadId, type: 'desktop-file-host-download-cancelled' });
			},
			file: async (names): Promise<FileResult<FileExportFile>> => {
				const file = this.#nextId();
				const error = await step({ file, kind: 'file', names: [...names] });
				if (error !== null) return { error, kind: 'error' };
				return {
					kind: 'ok',
					value: {
						close: () => step({ file, kind: 'end' }),
						drop: () => {
							void step({ file, kind: 'drop' });
						},
						write: (data) => step({ data, file, kind: 'data' }),
					},
				};
			},
			finish: () => step({ kind: 'finish' }),
			folder: (names) => step({ kind: 'folder', names: [...names] }),
		};
	}

	async #step(downloadId: number, step: DesktopDownloadStep): Promise<FileError | null> {
		const stepId = this.#nextId();
		const failure = await new Promise<DesktopDownloadFailure | null>((resolve) => {
			this.#stepping.set(stepId, resolve);
			// Main refuses a message only for names no folder holds.
			const sent = this.#post({
				downloadId,
				step,
				stepId,
				type: 'desktop-file-host-download-step',
			});
			if (!sent) this.stepped(stepId, 'invalid-name');
		});
		return failure === null ? null : { code: failure };
	}
}
