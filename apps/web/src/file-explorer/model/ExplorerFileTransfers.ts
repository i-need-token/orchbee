import { fileExplorerMessages } from '@orchbee/i18n';

import {
	type FileEntry,
	type FilePathRules,
	type FileResult,
	type FileTreePort,
	filePathBatches,
	filePathChild,
	filePathKey,
	filePathName,
} from '../../file-session';
import type { ExplorerMovedFile } from '../types/explorer-file-operations';
import { mutationFailureReason } from '../utils/mutationFailureReason';
import { distinctParents } from './distinctParents';
import type { ExplorerFileContext, ExplorerFileRun } from './ExplorerFileContext';
import type { ExplorerItem } from './explorer-item';
import { explorerDropFolder, isDirectlyIn } from './explorer-drop';
import type { ExplorerUndoElements } from './ExplorerUndoElements';
import { filePathParents } from './filePathParents';
import { isNameableItem } from './isNameableItem';
import { type ExplorerFileFailure, transferFiles } from './transferFiles';

interface ExplorerFileTransfersOptions {
	readonly context: ExplorerFileContext;
	readonly elements: ExplorerUndoElements;
}

/** What to do about the items that already stand where a move goes. */
type Overwrite = 'merge' | 'replace';

/** An item to move and where it goes, with what stands there. */
interface PlannedMove {
	readonly item: ExplorerItem;
	readonly standing: FileEntry | null;
	readonly to: string;
}

/** What stands at each of these paths, by its key. */
async function standingAt(
	tree: FileTreePort,
	paths: readonly string[],
	rules: FilePathRules,
	signal: AbortSignal,
): Promise<FileResult<ReadonlyMap<string, FileEntry>>> {
	const standing = new Map<string, FileEntry>();
	for (const batch of filePathBatches(paths)) {
		const result = await tree.stat(batch, signal);
		if (result.kind === 'error') return result;
		for (const item of result.value) {
			if (item.kind === 'entry') standing.set(filePathKey(item.path, rules), item.entry);
		}
	}
	return { kind: 'ok', value: standing };
}

/** Whether a folder stands where a folder goes, so VS Code offers to merge them; links never merge. */
function merges({ item, standing }: PlannedMove): boolean {
	return (
		item.directory &&
		item.entry?.symlink === false &&
		standing?.type === 'directory' &&
		!standing.symlink
	);
}

/** VS Code's words for several items in an undo label: its name, or how many files and folders. */
function itemsShape(items: readonly ExplorerItem[]): 'files' | 'folders' | 'mixed' | 'one' {
	if (items.length === 1) return 'one';
	const folders = items.some((item) => item.directory);
	const files = items.some((item) => !item.directory);
	if (folders && files) return 'mixed';
	return folders ? 'folders' : 'files';
}

/**
 * What VS Code's Explorer does with items dropped in its tree: the items of the tree move, asking
 * first while `explorer.confirm_drag_and_drop` asks it, or copy with the copy key held. Each is one
 * change on the Workspace's undo stack.
 */
export class ExplorerFileTransfers {
	readonly #context: ExplorerFileContext;
	readonly #elements: ExplorerUndoElements;

	constructor({ context, elements }: ExplorerFileTransfersOptions) {
		this.#context = context;
		this.#elements = elements;
	}

	/** Moves or copies the tree's own items where they were dropped, on `target` or below the rows. */
	async drop(
		dragged: readonly ExplorerItem[],
		target: ExplorerItem | null,
		copies: boolean,
	): Promise<void> {
		const shown = this.#context.shown();
		if (shown === null || !this.#context.editable) return;
		const { rules } = shown;
		const folder = explorerDropFolder(target, shown);
		const items = distinctParents(dragged.filter(isNameableItem), rules);
		if (copies) {
			if (items.length > 0) await this.#copy(items, folder, rules);
			return;
		}
		// VS Code asks about these too, and then leaves them where they are.
		const moving = items.filter((item) => !isDirectlyIn(item.path, folder, rules));
		const [first] = moving;
		if (first === undefined) return;
		const { format } = this.#context;
		const atRoot = filePathKey(folder, rules) === filePathKey(shown.root, rules);
		const goesAhead = await this.#context.confirm('explorer.confirm_drag_and_drop', {
			detail: '',
			focus: 'primary',
			message: format(fileExplorerMessages.moveQuestion, {
				count: moving.length,
				folder: atRoot ? shown.name : filePathName(folder, rules),
				name: first.name,
			}),
			names: this.#context.names(moving),
			primary: format(fileExplorerMessages.moveConfirm),
		});
		if (goesAhead) await this.#move(moving, folder, rules);
	}

	async #copy(items: readonly ExplorerItem[], folder: string, rules: FilePathRules): Promise<void> {
		const { format, signal, stack, tree } = this.#context;
		const suffix = this.#suffix(items);
		const { done, failure } = await this.#context.run(
			({ cancelled, requests, session }) =>
				transferFiles(session.mutations, {
					cancelled,
					conflict: 'increment',
					kind: 'copy',
					rules,
					signal: requests,
					sources: items.map((item) => item.path),
					targetDirectory: folder,
				}),
			items.length > 1 ? format(fileExplorerMessages.progressCopying, suffix) : undefined,
		);
		if (failure !== null) {
			this.#context.report(format(fileExplorerMessages.copyFailed, this.#failed(failure, rules)));
		}
		if (done.length === 0) return;
		stack.push(this.#elements.copied(done, format(fileExplorerMessages.undoCopy, suffix), rules));
		await tree.settle([folder]);
		if (signal.aborted) return;
		const files = new Set(
			items.filter((item) => !item.directory).map((item) => filePathKey(item.path, rules)),
		);
		await this.#context.openAll(
			done.filter(({ from }) => files.has(filePathKey(from, rules))).map(({ to }) => to),
			rules,
		);
	}

	async #move(items: readonly ExplorerItem[], folder: string, rules: FilePathRules): Promise<void> {
		const { format, operations, stack, workspaceId } = this.#context;
		const targets = items.map((item) => filePathChild(folder, item.name, rules));
		const standing = await this.#context.run(({ requests, session }) =>
			standingAt(session.tree, targets, rules, requests),
		);
		if (standing.kind === 'error') {
			const failure = { error: standing.error, path: items[0]?.path ?? null };
			this.#context.report(format(fileExplorerMessages.moveFailed, this.#failed(failure, rules)));
			return;
		}
		const moves = items.map((item): PlannedMove => {
			const to = filePathChild(folder, item.name, rules);
			return { item, standing: standing.value.get(filePathKey(to, rules)) ?? null, to };
		});
		const taken = moves.filter((move) => move.standing !== null);
		const overwrite = taken.length === 0 ? null : await this.#askOverwrite(taken);
		if (taken.length > 0 && overwrite === null) return;
		const suffix = this.#suffix(items);
		const moved: ExplorerMovedFile[] = [];
		let failure: ExplorerFileFailure | null = null;
		await this.#context.run(
			async (run) => {
				failure = await this.#moveAll(run, moves, folder, overwrite, rules, moved);
			},
			items.length > 1 ? format(fileExplorerMessages.progressMoving, suffix) : undefined,
		);
		this.#context.settleLater([
			folder,
			...filePathParents(
				items.map((item) => item.path),
				rules,
			),
		]);
		this.#reportMove(failure, rules);
		if (moved.length === 0) return;
		operations.tabs.moved(workspaceId, moved, rules);
		// A merge leaves nothing to move back, as the folders it joined are one.
		const back = moved.filter(({ replaced }) => replaced !== 'merge');
		if (back.length === 0) return;
		const kept = new Set(back.map(({ from }) => filePathKey(from, rules)));
		const label = this.#suffix(items.filter((item) => kept.has(filePathKey(item.path, rules))));
		stack.push(
			this.#elements.moved(back, format(fileExplorerMessages.undoMoveItems, label), rules),
		);
	}

	/** Moves what has its place free, then what merges or replaces; the first failure, if any. */
	async #moveAll(
		{ cancelled, requests, session }: ExplorerFileRun,
		moves: readonly PlannedMove[],
		folder: string,
		overwrite: Overwrite | null,
		rules: FilePathRules,
		moved: ExplorerMovedFile[],
	): Promise<ExplorerFileFailure | null> {
		const free = moves.filter((move) => move.standing === null);
		const taken = moves.filter((move) => move.standing !== null);
		const merged = new Set(
			overwrite === 'merge'
				? taken.filter(merges).map(({ item }) => filePathKey(item.path, rules))
				: [],
		);
		let failure: ExplorerFileFailure | null = null;
		for (const [group, conflict] of [
			[free, 'fail'],
			[taken, overwrite ?? 'fail'],
		] as const) {
			const transferred = await transferFiles(session.mutations, {
				cancelled,
				conflict,
				kind: 'move',
				rules,
				signal: requests,
				sources: group.map(({ item }) => item.path),
				targetDirectory: folder,
			});
			failure ??= transferred.failure;
			moved.push(
				...transferred.done.map((move): ExplorerMovedFile => {
					if (conflict === 'fail') return move;
					const merge = merged.has(filePathKey(move.from, rules));
					return { ...move, replaced: merge ? 'merge' : 'replace' };
				}),
			);
		}
		return failure;
	}

	/**
	 * VS Code's question about items that already stand where others go: whether to replace them, or,
	 * when a folder meets a folder, to merge or replace; null for neither.
	 */
	async #askOverwrite(taken: readonly PlannedMove[]): Promise<Overwrite | null> {
		const { format } = this.#context;
		const names = this.#context.names(taken.map(({ item, to }) => ({ name: item.name, path: to })));
		const values = { count: taken.length, name: taken[0]?.item.name ?? '' };
		const replace = format(fileExplorerMessages.replaceConfirm);
		if (!taken.some(merges)) {
			const answer = await this.#context.ask({
				detail: format(fileExplorerMessages.questionIrreversible),
				focus: 'cancel',
				message: format(fileExplorerMessages.replaceQuestion, values),
				names,
				primary: replace,
			});
			return answer.choice === 'primary' ? 'replace' : null;
		}
		const answer = await this.#context.ask({
			detail: format(fileExplorerMessages.mergeDetail),
			focus: 'cancel',
			message: format(fileExplorerMessages.mergeQuestion, values),
			names,
			primary: format(fileExplorerMessages.mergeConfirm),
			secondary: replace,
		});
		if (answer.choice === 'primary') return 'merge';
		return answer.choice === 'secondary' ? 'replace' : null;
	}

	#reportMove(failure: ExplorerFileFailure | null, rules: FilePathRules): void {
		if (failure === null) return;
		this.#context.report(
			this.#context.format(fileExplorerMessages.moveFailed, this.#failed(failure, rules)),
		);
	}

	#failed(
		failure: ExplorerFileFailure,
		rules: FilePathRules,
	): { readonly name: string; readonly reason: string } {
		return {
			name: filePathName(failure.path ?? '', rules),
			reason: this.#context.format(mutationFailureReason(failure.error)),
		};
	}

	/** What VS Code's labels call items: the name of one, or how many files and folders. */
	#suffix(items: readonly ExplorerItem[]): {
		readonly count: number;
		readonly name: string;
		readonly shape: ReturnType<typeof itemsShape>;
	} {
		return { count: items.length, name: items[0]?.name ?? '', shape: itemsShape(items) };
	}
}
