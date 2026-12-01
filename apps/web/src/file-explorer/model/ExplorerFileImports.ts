import { fileExplorerMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	type FileEntry,
	type FileError,
	type FileImportItem,
	type FileImportOutcome,
	type FilePathRules,
	filePathChild,
	filePathKey,
	filePathName,
	isFilePathWithin,
} from '../../file-session';
import { mutationFailureReason } from '../utils/mutationFailureReason';
import { askOverwrite } from './askOverwrite';
import type { ExplorerFileContext } from './ExplorerFileContext';
import type { ExplorerItem } from './explorer-item';
import { explorerDropFolder } from './explorer-drop';
import { explorerPasteFolders } from './explorerPasteFolders';
import type { ExplorerUndoElements } from './ExplorerUndoElements';
import { type IncomingItem, readIncoming } from './incoming-files';
import { standingAt } from './standingAt';

interface ExplorerFileImportsOptions {
	readonly context: ExplorerFileContext;
	readonly elements: ExplorerUndoElements;
}

/** An item to bring in, and what it does to an item of its name where it goes. */
interface PlannedImport {
	readonly conflict: FileImportItem['conflict'];
	readonly item: IncomingItem;
}

/** What an import came to. */
class ImportResult {
	failure: { readonly error: FileError; readonly name: string } | null = null;
	/** The names of the files and folders that could not be read. */
	readonly unreadable: string[] = [];
	/** Where each dropped or pasted item went, in their order; null while it did not. */
	readonly #taken = new Map<FileImportItem, string | null>();

	/** Where the dropped or pasted items that went in stand, in their order. */
	get paths(): readonly string[] {
		return [...this.#taken.values()].filter((path) => path !== null);
	}

	/** Takes note of an item that was itself dropped or pasted, not one a folder of them holds. */
	take(item: FileImportItem): void {
		// A merge leaves nothing to take back, as the folders it joined are one.
		if (item.conflict !== 'merge') this.#taken.set(item, null);
	}

	/** What one folder's part of it hears of each item as it ends. */
	settles(folder: string, rules: FilePathRules): (outcome: FileImportOutcome) => void {
		return (outcome) => {
			const name = incomingName(outcome.item.path);
			switch (outcome.kind) {
				case 'failed':
					this.failure ??= { error: outcome.error, name };
					break;
				case 'imported':
					if (!this.#taken.has(outcome.item)) break;
					this.#taken.set(outcome.item, filePathChild(folder, outcome.path, rules));
					break;
				case 'unreadable':
					this.unreadable.push(name);
					break;
			}
		};
	}
}

function incomingName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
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
				result.unreadable.push(incomingName(held.path));
				continue;
			}
			const itself = held.path === item.name;
			const taken = {
				conflict: itself ? conflict : below,
				content: held.content,
				path: held.path,
			};
			if (itself) result.take(taken);
			yield taken;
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
 * What VS Code's Explorer does with files and folders dropped on it or pasted into it from outside:
 * it copies them in, as one change on the Workspace's undo stack. A drop asks first about folders
 * dropped on the root and about each item whose name is taken; a paste asks once, and gives each item
 * the next free name.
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
		this.#context.operations.focusWindow();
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
		if (planned.length > 0) await this.#import(planned, folder, rules);
	}

	/**
	 * VS Code's paste of files and folders copied outside Orchbee into the focused folder, the focused
	 * file's folder or the root, once the person agrees while `explorer.confirm_paste_native` asks.
	 * The first item pasted takes the selection, and a single file opens pinned while the tree keeps
	 * the keys. `sources` tells where the items are, as for a drop.
	 */
	async paste(
		incoming: readonly IncomingItem[],
		sources: Promise<readonly string[] | null>,
	): Promise<void> {
		const { format, stack, tree } = this.#context;
		const shown = this.#context.shown();
		if (shown === null || !this.#context.editable || incoming.length === 0) return;
		const { rules } = shown;
		const paths = await sources;
		const items = incoming.map((item) => ({ ...item, source: paths?.[item.place] ?? '' }));
		if (!(await this.#asksPaste(items))) return;
		const into = explorerPasteFolders(
			shown,
			items.map(({ source }) => source),
		);
		if (into === null) {
			this.#context.report(format(fileExplorerMessages.pasteAncestor));
			return;
		}
		const targets = new Map<string, PlannedImport[]>();
		for (const [index, item] of items.entries()) {
			const target = into[index] ?? shown.root;
			const planned: PlannedImport = { conflict: 'increment', item };
			const others = targets.get(target);
			if (others === undefined) targets.set(target, [planned]);
			else others.push(planned);
		}
		const values = { count: items.length, name: items[0]?.name ?? '' };
		const result = await this.#bring(
			targets,
			{
				cancellable: format(fileExplorerMessages.progressPasting, values),
				label: format(fileExplorerMessages.undoPaste, values),
			},
			rules,
		);
		const [unreadable] = result.unreadable;
		if (result.failure !== null) {
			this.#reportPaste(result.failure.name, mutationFailureReason(result.failure.error));
		} else if (unreadable !== undefined) {
			this.#reportPaste(unreadable, fileExplorerMessages.readFailureFailed);
		}
		const [first] = result.paths;
		if (first !== undefined) {
			const label = format(fileExplorerMessages.undoPaste, {
				count: result.paths.length,
				name: filePathName(first, rules),
			});
			stack.push(this.#elements.imported(result.paths, label, rules));
		}
		await tree.settle([...targets.keys()]);
		if (first !== undefined) {
			await this.#context.showPasted(first, result.paths.length === 1, rules);
		}
	}

	/** VS Code's question before a paste of files copied outside, by their paths where it knows them. */
	#asksPaste(
		items: readonly { readonly name: string; readonly place: number; readonly source: string }[],
	): Promise<boolean> {
		const { format } = this.#context;
		return this.#context.confirm('explorer.confirm_paste_native', {
			detail: '',
			focus: 'primary',
			message: format(fileExplorerMessages.pasteQuestion, {
				count: items.length,
				name: items[0]?.name ?? '',
			}),
			names: this.#context.names(
				items.map(({ name, place, source }) => ({
					name: source === '' ? name : source,
					path: String(place),
				})),
			),
			primary: format(fileExplorerMessages.pasteConfirm),
		});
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

	async #import(
		planned: readonly PlannedImport[],
		folder: string,
		rules: FilePathRules,
	): Promise<void> {
		const { format, signal, stack, tree } = this.#context;
		const values = { count: planned.length, name: planned[0]?.item.name ?? '' };
		const { failure, paths, unreadable } = await this.#bring(
			new Map([[folder, planned]]),
			{
				cancellable: format(fileExplorerMessages.progressImporting, values),
				label: format(fileExplorerMessages.undoImport, values),
			},
			rules,
		);
		if (failure !== null) this.#report(failure.name, mutationFailureReason(failure.error));
		if (unreadable.length > 0) {
			const { length } = unreadable;
			this.#context.report(format(fileExplorerMessages.importUnreadable, { count: length }));
		}
		const [path] = paths;
		if (path !== undefined) {
			const label = format(fileExplorerMessages.undoImport, {
				count: paths.length,
				name: filePathName(path, rules),
			});
			stack.push(this.#elements.imported(paths, label, rules));
		}
		await tree.settle([folder]);
		const single = planned.length === 1 && planned[0]?.item.directory === false;
		if (path === undefined || !single || signal.aborted || !this.#context.opensDropped) return;
		await this.#context.open(path, rules, true);
	}

	/** Copies in what goes to each folder, one folder after the other, until it is called off. */
	async #bring(
		targets: ReadonlyMap<string, readonly PlannedImport[]>,
		running: { readonly cancellable: string; readonly label: string },
		rules: FilePathRules,
	): Promise<ImportResult> {
		const result = new ImportResult();
		await this.#context.run(async ({ cancelled, session }) => {
			for (const [targetDirectory, planned] of targets) {
				const ended = await session.transfers.import(
					{
						items: importItems(planned, result),
						settled: result.settles(targetDirectory, rules),
						targetDirectory,
					},
					cancelled,
				);
				if (ended.kind !== 'error' || ended.error.code === 'cancelled') continue;
				result.failure ??= { error: ended.error, name: planned[0]?.item.name ?? '' };
			}
		}, running);
		return result;
	}

	#reportPaste(name: string, reason: MessageDescriptor): void {
		const { format } = this.#context;
		this.#context.report(
			format(fileExplorerMessages.pasteFailed, { name, reason: format(reason) }),
		);
	}

	#report(name: string, reason: MessageDescriptor): void {
		const { format } = this.#context;
		this.#context.report(format(fileExplorerMessages.copyFailed, { name, reason: format(reason) }));
	}
}
