import { createBrowserRandomIdentifier } from '../../browser-random-identifier';
import type { FileContentPort } from '../../file-session';

const MEBIBYTE = 1024 * 1024;
/** The most files a replace or its undo reads and writes at once. */
const PARALLEL_FILES = 8;

/** How a replace and its undo reach the files: the content port, and the ceiling a read keeps. */
export interface TextSearchFiles {
	readonly content: FileContentPort;
	/**
	 * The text editor's ceiling, VS Code's `workbench.editorLargeFileConfirmation`: 1024 MB for a
	 * file on this computer, 10 MB for one on another machine.
	 */
	readonly limit: number;
}

export function textSearchFiles(content: FileContentPort, remote: boolean): TextSearchFiles {
	return { content, limit: (remote ? 10 : 1024) * MEBIBYTE };
}

/** A fresh write request ID: 32 lowercase hex digits. */
export function writeRequestId(): string {
	return createBrowserRandomIdentifier();
}

/** Runs `task` on each item, a few at a time, and answers their results in the items' order. */
export async function eachFewAtOnce<Item, Result>(
	items: readonly Item[],
	task: (item: Item) => Promise<Result>,
	signal: AbortSignal,
): Promise<(Result | undefined)[]> {
	const results: (Result | undefined)[] = Array.from({ length: items.length }, () => undefined);
	let next = 0;
	const work = async (): Promise<void> => {
		while (next < items.length && !signal.aborted) {
			const index = next;
			next += 1;
			const item = items[index];
			if (item !== undefined) results[index] = await task(item);
		}
	};
	await Promise.all(Array.from({ length: Math.min(PARALLEL_FILES, items.length) }, work));
	return results;
}
