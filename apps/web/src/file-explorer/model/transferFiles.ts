import {
	type FileError,
	type FileMutationPort,
	type FilePathRules,
	filePathBatches,
	filePathKey,
} from '../../file-session';
import type { ExplorerMovedFile } from '../types/explorer-file-operations';
import { mutationRequestId } from '../utils/mutationRequestId';

/** The first failure of an operation, and the item it was about when it was one item's. */
export interface ExplorerFileFailure {
	readonly error: FileError;
	readonly path: string | null;
}

type TransferRequest = Parameters<FileMutationPort['transfer']>[0];

interface TransferOptions extends Omit<TransferRequest, 'requestId'> {
	/** Ends the transfer between its requests; a request it already sent runs to its end. */
	readonly cancelled?: AbortSignal | undefined;
	readonly rules: FilePathRules;
	readonly signal: AbortSignal;
}

/** What a transfer came to across its requests. */
interface TransferredFiles {
	/** Where the items it took went; an item that was there already is left out. */
	readonly done: readonly ExplorerMovedFile[];
	readonly failure: ExplorerFileFailure | null;
}

/** A request this quick lets the next one take twice as many items, and a slower one half as many. */
const QUICK_REQUEST_MILLISECONDS = 250;
const MOST_ITEMS = 256;

/**
 * Moves or copies items in as many requests as they need. The requests grow while they are quick and
 * shrink to single items while they are not, so a transfer of large folders can be called off
 * between any two. An item that fails leaves the others to go on, and a request that fails ends the
 * transfer; the first failure is reported.
 */
export async function transferFiles(
	mutations: FileMutationPort,
	{ cancelled, conflict, kind, rules, signal, sources, targetDirectory }: TransferOptions,
): Promise<TransferredFiles> {
	const done: ExplorerMovedFile[] = [];
	let failure: ExplorerFileFailure | null = null;
	let most = 1;
	let next = 0;
	while (next < sources.length && cancelled?.aborted !== true) {
		const [batch = []] = filePathBatches(sources.slice(next, next + most), {
			beside: [targetDirectory],
		});
		next += batch.length;
		const started = performance.now();
		const result = await mutations.transfer(
			{ conflict, kind, requestId: mutationRequestId(), sources: batch, targetDirectory },
			signal,
		);
		most =
			performance.now() - started < QUICK_REQUEST_MILLISECONDS
				? Math.min(most * 2, MOST_ITEMS)
				: Math.max(most >> 1, 1);
		if (result.kind === 'error') {
			failure ??= { error: result.error, path: batch[0] ?? null };
			break;
		}
		for (const item of result.value) {
			if (item.error !== null) failure ??= { error: item.error, path: item.source };
			else if (
				item.path !== null &&
				filePathKey(item.path, rules) !== filePathKey(item.source, rules)
			) {
				done.push({ from: item.source, to: item.path });
			}
		}
	}
	return { done, failure };
}
