import { fileExplorerMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	type FileEntry,
	type FileError,
	type FileImportItem,
	type FileImportOutcome,
	type FilePathRules,
	filePathChild,
	filePathKey,
	isFilePathWithin,
} from '../../file-session';
import { mutationFailureReason } from '../utils/mutationFailureReason';
import { askOverwrite } from './askOverwrite';
import type { ExplorerFileContext } from './ExplorerFileContext';
import type { ExplorerItem } from './explorer-item';
import { explorerDropFolder } from './explorer-drop';
import type { ExplorerUndoElements } from './ExplorerUndoElements';
import { type IncomingItem, readIncoming } from './incoming-files';
import { standingAt } from './standingAt';

interface ExplorerFileImportsOptions {
	readonly context: ExplorerFileContext;
	readonly elements: ExplorerUndoElements;
}

/** An item to bring in, and what it does to an item of its name where it goes. */
interface PlannedImport {
	readonly conflict: 'fail' | 'merge' | 'replace';
	readonly item: IncomingItem;
}

/** What an import came to. */
class ImportResult {
	failure: { readonly error: FileError; readonly name: string } | null = null;
	/** The names of the items it brought in, where they went; what a folder holds is left out. */
	readonly imported: string[] = [];
	unreadable = 0;
	readonly #merged: ReadonlySet<string>;

	constructor(planned: readonly PlannedImport[]) {
		this.#merged = new Set(
			planned.filter(({ conflict }) => conflict === 'merge').map(({ item }) => item.name),
		);
	}

	readonly settle = (outcome: FileImportOutcome): void => {
		const { path } = outcome.item;
		switch (outcome.kind) {
			case 'failed':
				this.failure ??= {
					error: outcome.error,
					name: path.slice(path.lastIndexOf('/') + 1),
				};
				break;
			case 'imported':
				// A merge leaves nothing to take back, as the folders it joined are one.
				if (!path.includes('/') && !this.#merged.has(path)) this.imported.push(outcome.path);
				break;
			case 'unreadable':
				this.unreadable += 1;
				break;
		}
	};
}

/** What an import brings: the items and all they hold. */
async function* importItems(
	planned: readonly PlannedImport[],
	result: ImportResult,
): AsyncGenerator<FileImportItem> {
	for (const { conflict, item } of planned) {
		const below = conflict === 'merge' ? 'merge' : 'fail';
		for await (const held of readIncoming(item)) {
			if (held.kind === 'unreadable') {
				result.unreadable += 1;
				continue;
			}
			yield {
				conflict: held.path === item.name ? conflict : below,
				content: held.content,
				path: held.path,
			};
		}
	}
}

/** Why VS Code copies no item from `source` to `to` on one machine, as it says; null when it does. */
function selfCopyReason(
	source: string,
	to: string,
	standing: FileEntry | null,
	rules: FilePathRules,
): MessageDescriptor | null {
	if (isFilePathWithin(to, source, rules)) return fileExplorerMessages.mutationFailureIntoItself;
	if (standing !== null && isFilePathWithin(source, to, rules)) {
		return fileExplorerMessages.mutationFailureReplacesItsFolder;
	}
	return null;
}

/**
 * What VS Code's Explorer does with files and folders dropped on it from outside: it copies them in,
 * after it asked about folders dropped on the root and about each item whose name is taken. An import
 * is one change on the Workspace's undo stack.
 */
export class ExplorerFileImports {
	readonly #context: ExplorerFileContext;
	readonly #elements: ExplorerUndoElements;

	constructor({ context, elements }: ExplorerFileImportsOptions) {
		this.#context = context;
		this.#elements = elements;
	}

	/**
	 * Copies in what was dropped on `target` or below the rows. `sources` tells where the items are on
	 * the machine that holds the tree, by their places; null where they are elsewhere.
	 */
	async drop(
		incoming: readonly IncomingItem[],
		target: ExplorerItem | null,
		sources: Promise<readonly string[] | null>,
	): Promise<void> {
		const shown = this.#context.shown();
		if (shown === null || !this.#context.editable || incoming.length === 0) return;
		const { rules } = shown;
		const folder = explorerDropFolder(target, shown);
		const atRoot = filePathKey(folder, rules) === filePathKey(shown.root, rules);
		if (atRoot && !(await this.#asksFolders(incoming))) return;
		const standing = await this.#context.run(({ requests, session }) =>
			standingAt(
				session.tree,
				incoming.map(({ name }) => filePathChild(folder, name, rules)),
				rules,
				requests,
			),
		);
		if (standing.kind === 'error') {
			this.#report(incoming[0]?.name ?? '', mutationFailureReason(standing.error));
			return;
		}
		const paths = await sources;
		const planned: PlannedImport[] = [];
		for (const item of incoming) {
			const to = filePathChild(folder, item.name, rules);
			const there = standing.value.get(filePathKey(to, rules)) ?? null;
			const source = paths?.[item.place] ?? '';
			const reason = source === '' ? null : selfCopyReason(source, to, there, rules);
			if (reason !== null) {
				this.#report(item.name, reason);
				continue;
			}
			if (there === null) {
				planned.push({ conflict: 'fail', item });
				continue;
			}
			const merges = item.directory && there.type === 'directory' && !there.symlink;
			const conflict = await askOverwrite(this.#context, [{ name: item.name, path: to }], merges);
			if (conflict !== null) planned.push({ conflict, item });
		}
		if (planned.length > 0) await this.#bring(planned, folder, rules);
	}

	/** VS Code's question about folders dropped on the root, which its other answer would add to it. */
	async #asksFolders(incoming: readonly IncomingItem[]): Promise<boolean> {
		const folders = incoming.filter((item) => item.directory);
		const [first] = folders;
		if (first === undefined) return true;
		const { format } = this.#context;
		const values = { count: folders.length, name: first.name };
		const answer = await this.#context.ask({
			detail: '',
			focus: 'primary',
			message: format(fileExplorerMessages.importFoldersQuestion, values),
			names: [],
			primary: format(fileExplorerMessages.importFoldersConfirm, values),
		});
		return answer.choice === 'primary';
	}

	async #bring(
		planned: readonly PlannedImport[],
		folder: string,
		rules: FilePathRules,
	): Promise<void> {
		const { format, signal, stack, tree } = this.#context;
		const name = planned[0]?.item.name ?? '';
		const result = new ImportResult(planned);
		const ended = await this.#context.run(
			({ cancelled, session }) =>
				session.transfers.import(
					{ items: importItems(planned, result), settled: result.settle, targetDirectory: folder },
					cancelled,
				),
			format(fileExplorerMessages.progressImporting, { count: planned.length, name }),
		);
		if (ended.kind === 'error' && ended.error.code !== 'cancelled') {
			result.failure ??= { error: ended.error, name };
		}
		const { failure, imported, unreadable } = result;
		if (failure !== null) this.#report(failure.name, mutationFailureReason(failure.error));
		if (unreadable > 0) {
			this.#context.report(format(fileExplorerMessages.importUnreadable, { count: unreadable }));
		}
		const [first] = imported;
		const paths = imported.map((each) => filePathChild(folder, each, rules));
		if (first !== undefined) {
			const label = format(fileExplorerMessages.undoImport, {
				count: imported.length,
				name: first,
			});
			stack.push(this.#elements.imported(paths, label, rules));
		}
		await tree.settle([folder]);
		const [path] = paths;
		const single = planned.length === 1 && planned[0]?.item.directory === false;
		if (path === undefined || !single || signal.aborted || !this.#context.opensDropped) return;
		await this.#context.open(path, rules, true);
	}

	#report(name: string, reason: MessageDescriptor): void {
		const { format } = this.#context;
		this.#context.report(format(fileExplorerMessages.copyFailed, { name, reason: format(reason) }));
	}
}
