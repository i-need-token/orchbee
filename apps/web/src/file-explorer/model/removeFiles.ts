import { type FileMutationPort, filePathBatches } from '../../file-session';
import { mutationRequestId } from '../utils/mutationRequestId';
import type { ExplorerFileFailure } from './transferFiles';

export type ExplorerDeleteMode = 'permanent' | 'trash';

/** What a deletion came to across its requests. */
interface ExplorerRemoval {
	/** The items it deleted. */
	readonly deleted: readonly string[];
	readonly failure: ExplorerFileFailure | null;
	/** What an undo restores, one per request that kept anything. */
	readonly stashes: readonly string[];
}

/** What a deletion to undo later deletes, and how. */
export interface ExplorerDeletion {
	/** Passes over what is already gone, as VS Code's retry of a failed deletion does. */
	readonly ignoreMissing: boolean;
	readonly mode: ExplorerDeleteMode;
	readonly paths: readonly string[];
}

/** Deletes items with what an undo recreates. */
export async function removeFiles(
	mutations: FileMutationPort,
	{ ignoreMissing, mode, paths }: ExplorerDeletion,
	signal: AbortSignal,
): Promise<ExplorerRemoval> {
	const deleted: string[] = [];
	const stashes: string[] = [];
	let failure: ExplorerFileFailure | null = null;
	for (const batch of filePathBatches(paths)) {
		const result = await mutations.delete(
			{ capture: true, mode, paths: batch, requestId: mutationRequestId() },
			signal,
		);
		if (result.kind === 'error') {
			failure ??= { error: result.error, path: batch[0] ?? null };
			continue;
		}
		if (result.value.stash !== null) stashes.push(result.value.stash);
		for (const item of result.value.items) {
			if (item.error === null) deleted.push(item.path);
			else if (!(ignoreMissing && item.error.code === 'not-found')) {
				failure ??= { error: item.error, path: item.path };
			}
		}
	}
	return { deleted, failure, stashes };
}
