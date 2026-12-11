import { fileExplorerMessages } from '@orchbee/i18n';

import {
	type FileError,
	type FileMutationPort,
	type FilePathRules,
	type FileResult,
	type FileUndoElement,
	filePathBatches,
	filePathKey,
	filePathParent,
} from '../../file-session';
import { EXPLORER_UNDO_SOURCE } from '../constants/explorer-undo-source';
import type { ExplorerMovedFile } from '../types/explorer-file-operations';
import { mutationRequestId } from '../utils/mutationRequestId';
import type { ExplorerFileContext } from './ExplorerFileContext';
import { filePathParents } from './filePathParents';
import { type ExplorerDeleteMode, type ExplorerDeletion, removeFiles } from './removeFiles';
import { type ExplorerFileFailure, transferFiles } from './transferFiles';

type PathItems = readonly { readonly error: FileError | null; readonly path: string }[];

const UNAVAILABLE: FileError = { code: 'unavailable' };

/** The first failure of a request, of the whole or of one item. */
function firstFailure(result: FileResult<PathItems>): ExplorerFileFailure | null {
	if (result.kind === 'error') return { error: result.error, path: null };
	const failed = result.value.find((item) => item.error !== null);
	if (failed === undefined || failed.error === null) return null;
	return { error: failed.error, path: failed.path };
}

/**
 * Deletes what an undo takes away, to the trash where the machine has one, as VS Code's bulk edits
 * delete what they undo; `capture` keeps what a redo brings back.
 */
async function discardFiles(
	mutations: FileMutationPort,
	paths: readonly string[],
	capture: boolean,
	signal: AbortSignal,
): Promise<{ readonly error: FileError | null; readonly stashes: readonly string[] }> {
	const stashes: string[] = [];
	for (const batch of filePathBatches(paths)) {
		let mode: ExplorerDeleteMode = 'trash';
		for (;;) {
			const result = await mutations.delete(
				{ capture, mode, paths: batch, requestId: mutationRequestId() },
				signal,
			);
			const failure = firstFailure(
				result.kind === 'error' ? result : { kind: 'ok', value: result.value.items },
			);
			if (mode === 'trash' && failure?.error.code === 'trash-unavailable') {
				mode = 'permanent';
				continue;
			}
			if (failure !== null) return { error: failure.error, stashes };
			if (result.kind === 'ok' && result.value.stash !== null) stashes.push(result.value.stash);
			break;
		}
	}
	return { error: null, stashes };
}

/** Recreates what captured deletions removed, and says which items came back. */
async function restoreFiles(
	mutations: FileMutationPort,
	stashes: readonly string[],
	signal: AbortSignal,
): Promise<{ readonly error: FileError | null; readonly restored: readonly string[] }> {
	const restored: string[] = [];
	for (const stash of stashes) {
		const result = await mutations.restore({ requestId: mutationRequestId(), stash }, signal);
		const failure = firstFailure(result);
		if (failure !== null) return { error: failure.error, restored };
		if (result.kind === 'ok') restored.push(...result.value.map((item) => item.path));
	}
	return { error: null, restored };
}

/**
 * The Explorer's changes as the Workspace's undo stack keeps them. Each undo or redo runs in the
 * Workspace's session of its time, which may be a later one than the change's, and reaches the
 * overlay's tabs and the folders it changed as the change did.
 */
export class ExplorerUndoElements {
	readonly #context: ExplorerFileContext;

	constructor(context: ExplorerFileContext) {
		this.#context = context;
	}

	/** A created file or folder. */
	created(
		path: string,
		name: string,
		type: 'directory' | 'file',
		rules: FilePathRules,
	): FileUndoElement {
		const { format, operations, workspaceId } = this.#context;
		const parents = filePathParents([path], rules);
		return {
			confirmBeforeUndo: true,
			label: format(fileExplorerMessages.undoCreate, { name }),
			redo: (signal) =>
				this.#held(async (mutations) => {
					const result = await mutations.create(
						{ path, requestId: mutationRequestId(), type },
						signal,
					);
					this.#context.settleLater(parents);
					return result.kind === 'error' ? result.error : null;
				}),
			resources: [filePathKey(path, rules)],
			source: EXPLORER_UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const { error } = await discardFiles(mutations, [path], false, signal);
					if (error === null)
						operations.tabs.deleted(workspaceId, this.#context.machine, [path], rules);
					this.#context.settleLater(parents);
					return error;
				}),
		};
	}

	/** Moved or renamed items; what they replaced where they went does not come back. */
	moved(moves: readonly ExplorerMovedFile[], label: string, rules: FilePathRules): FileUndoElement {
		const back = moves.map(({ from, to }) => ({ from: to, to: from })).reverse();
		return {
			confirmBeforeUndo: this.#context.confirmsUndo(false),
			label,
			redo: (signal) => this.#held((mutations) => this.#renameAll(mutations, moves, rules, signal)),
			resources: moves.flatMap(({ from, to }) => [
				filePathKey(from, rules),
				filePathKey(to, rules),
			]),
			source: EXPLORER_UNDO_SOURCE,
			undo: (signal) => this.#held((mutations) => this.#renameAll(mutations, back, rules, signal)),
		};
	}

	/**
	 * Copied items, which an undo deletes. A redo brings back what the undo kept of them, and copies
	 * a file too large to keep again from its source.
	 */
	copied(
		copies: readonly ExplorerMovedFile[],
		label: string,
		rules: FilePathRules,
	): FileUndoElement {
		const { operations, workspaceId } = this.#context;
		const resources = copies.flatMap(({ from, to }) => [
			filePathKey(to, rules),
			filePathKey(from, rules),
		]);
		let current = copies;
		let stashes: readonly string[] = [];
		const parents = (): readonly string[] =>
			filePathParents(
				current.map(({ to }) => to),
				rules,
			);
		return {
			confirmBeforeUndo: this.#context.confirmsUndo(true),
			label,
			redo: (signal) =>
				this.#held(async (mutations) => {
					const { error, restored } = await restoreFiles(mutations, stashes, signal);
					const recopied =
						error === null
							? await this.#copyAgain(mutations, current, restored, rules, signal)
							: { copies: current, error };
					current = recopied.copies;
					this.#context.settleLater(parents());
					return recopied.error;
				}),
			resources,
			source: EXPLORER_UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const paths = current.map(({ to }) => to);
					const discarded = await discardFiles(mutations, paths, true, signal);
					if (discarded.error === null) {
						stashes = discarded.stashes;
						operations.tabs.deleted(workspaceId, this.#context.machine, paths, rules);
					}
					this.#context.settleLater(parents());
					return discarded.error;
				}),
		};
	}

	/**
	 * Items brought in from outside, which an undo deletes. A redo brings back what the undo kept of
	 * them, as VS Code's does.
	 */
	imported(paths: readonly string[], label: string, rules: FilePathRules): FileUndoElement {
		const { operations, workspaceId } = this.#context;
		const parents = filePathParents(paths, rules);
		let stashes: readonly string[] = [];
		return {
			confirmBeforeUndo: this.#context.confirmsUndo(true),
			label,
			redo: (signal) =>
				this.#held(async (mutations) => {
					if (stashes.length === 0) return { code: 'undo-expired' };
					const { error } = await restoreFiles(mutations, stashes, signal);
					this.#context.settleLater(parents);
					return error;
				}),
			resources: paths.map((path) => filePathKey(path, rules)),
			source: EXPLORER_UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const discarded = await discardFiles(mutations, paths, true, signal);
					if (discarded.error === null) {
						stashes = discarded.stashes;
						operations.tabs.deleted(workspaceId, this.#context.machine, paths, rules);
					}
					this.#context.settleLater(parents);
					return discarded.error;
				}),
		};
	}

	/** Deleted items, of which an undo brings back what `stashes` keep. */
	deleted(
		deletion: ExplorerDeletion,
		kept: readonly string[],
		name: string,
		rules: FilePathRules,
	): FileUndoElement {
		const { format, operations, workspaceId } = this.#context;
		const { paths } = deletion;
		const parents = filePathParents(paths, rules);
		let stashes = kept;
		return {
			confirmBeforeUndo: false,
			label: format(fileExplorerMessages.undoDelete, { count: paths.length, name }),
			redo: (signal) =>
				this.#held(async (mutations) => {
					const removal = await removeFiles(mutations, deletion, signal);
					if (removal.deleted.length > 0) {
						operations.tabs.deleted(workspaceId, this.#context.machine, removal.deleted, rules);
					}
					this.#context.settleLater(parents);
					if (removal.failure !== null) return removal.failure.error;
					stashes = removal.stashes;
					return null;
				}),
			resources: paths.map((path) => filePathKey(path, rules)),
			source: EXPLORER_UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const { error } = await restoreFiles(mutations, stashes, signal);
					this.#context.settleLater(parents);
					return error;
				}),
		};
	}

	/** Runs an undo's or a redo's requests in the Workspace's session of the time. */
	async #held(
		run: (mutations: FileMutationPort) => Promise<FileError | null>,
	): Promise<FileError | null> {
		const hold = this.#context.operations.hold(this.#context.workspaceId, this.#context.terminal);
		if (hold === null) return UNAVAILABLE;
		try {
			return await run(hold.session.mutations);
		} finally {
			hold.release();
		}
	}

	async #renameAll(
		mutations: FileMutationPort,
		moves: readonly ExplorerMovedFile[],
		rules: FilePathRules,
		signal: AbortSignal,
	): Promise<FileError | null> {
		const { operations, workspaceId } = this.#context;
		try {
			for (const { from, to } of moves) {
				const result = await mutations.rename({ from, requestId: mutationRequestId(), to }, signal);
				if (result.kind === 'error') return result.error;
				operations.tabs.moved(workspaceId, this.#context.machine, [{ from, to }], rules);
			}
			return null;
		} finally {
			this.#context.settleLater(
				filePathParents(
					moves.flatMap(({ from, to }) => [from, to]),
					rules,
				),
			);
		}
	}

	/** Copies again the items a redo's restore left out, each from where it was copied. */
	async #copyAgain(
		mutations: FileMutationPort,
		copies: readonly ExplorerMovedFile[],
		restored: readonly string[],
		rules: FilePathRules,
		signal: AbortSignal,
	): Promise<{ readonly copies: readonly ExplorerMovedFile[]; readonly error: FileError | null }> {
		const back = new Set(restored.map((path) => filePathKey(path, rules)));
		const current = [...copies];
		for (const [index, copy] of copies.entries()) {
			const targetDirectory = filePathParent(copy.to, rules);
			if (back.has(filePathKey(copy.to, rules)) || targetDirectory === null) continue;
			const { done, failure } = await transferFiles(mutations, {
				conflict: 'increment',
				kind: 'copy',
				rules,
				signal,
				sources: [copy.from],
				targetDirectory,
			});
			if (failure !== null) return { copies: current, error: failure.error };
			const [again] = done;
			if (again !== undefined) current[index] = again;
		}
		return { copies: current, error: null };
	}
}
