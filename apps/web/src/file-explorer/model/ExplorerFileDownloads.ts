import { fileExplorerMessages } from '@orchbee/i18n';

import type { DesktopFileDownload, DesktopFileDownloads, FilePathRules } from '../../file-session';
import { mutationFailureReason } from '../utils/mutationFailureReason';
import type { ExplorerFileContext } from './ExplorerFileContext';
import type { ExplorerItem } from './explorer-item';
import { explorerContext } from './explorerContext';
import { isNameableItem } from './isNameableItem';

interface ExplorerFileDownloadsOptions {
	readonly context: ExplorerFileContext;
	readonly downloads: DesktopFileDownloads;
}

/**
 * VS Code's Download..., which copies the items of a tree on another machine to this computer, one
 * after the other, each to the place the person chooses for it. Cancelling one, or one that fails,
 * leaves the rest. A download is whole at its place, or nothing of it stays.
 */
export class ExplorerFileDownloads {
	readonly #context: ExplorerFileContext;
	readonly #downloads: DesktopFileDownloads;

	constructor({ context, downloads }: ExplorerFileDownloadsOptions) {
		this.#context = context;
		this.#downloads = downloads;
	}

	/** Downloads the items VS Code's command acts on, the root without any. */
	async download(): Promise<void> {
		const { format } = this.#context;
		const shown = this.#context.shown();
		if (shown === null) return;
		const items = explorerContext(shown).filter(
			(item) => item.path === shown.root || isNameableItem(item),
		);
		for (const item of items) {
			const download = await this.#downloads.choose({
				button: format(fileExplorerMessages.downloadConfirm),
				name: item.name,
				title: format(fileExplorerMessages.downloadTitle),
			});
			if (download === null || !(await this.#bring(item, download, shown.rules))) return;
		}
	}

	/** Brings one item to its place; whether it got there. */
	async #bring(
		{ name, path }: ExplorerItem,
		download: DesktopFileDownload,
		rules: FilePathRules,
	): Promise<boolean> {
		const { format } = this.#context;
		const leftOut: string[] = [];
		const error = await this.#context.run(
			async ({ cancelled, session }) => {
				const ended = await session.transfers.export(
					{ leftOut: (each) => leftOut.push(each), path, rules, target: download },
					cancelled,
				);
				const failure = ended.kind === 'error' ? ended.error : await download.finish();
				if (failure !== null) download.cancel();
				return failure;
			},
			{
				cancellable: format(fileExplorerMessages.progressDownloading, { name }),
				label: format(fileExplorerMessages.runningDownload, { name }),
			},
		);
		if (error !== null) {
			if (error.code !== 'cancelled') {
				const reason = format(mutationFailureReason(error));
				this.#context.report(format(fileExplorerMessages.downloadFailed, { name, reason }));
			}
			return false;
		}
		const [first] = leftOut;
		if (first !== undefined) {
			this.#context.report(
				format(fileExplorerMessages.downloadLeftOut, {
					count: leftOut.length,
					folder: name,
					name: first,
				}),
			);
		}
		return true;
	}
}
