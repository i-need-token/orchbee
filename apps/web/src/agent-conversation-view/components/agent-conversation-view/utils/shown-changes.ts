import type { ConversationFileChange } from '../../../../agent-conversation-model';
import { type ChangedFile, CONVERSATION_LIMITS } from '../../../../agent-conversation-policy';

/** The changes to show of a file: each the turn made, or only its deletion where it ended so. */
export function shownChanges(file: ChangedFile): ChangedFile['changes'] {
	const last = file.changes.at(-1);
	return file.deleted && last !== undefined ? [last] : file.changes;
}

/** About how many lines a file's changes come to, for the room they take before they are drawn. */
export function guessedLines(changes: readonly ConversationFileChange[]): number {
	let lines = 0;
	for (const { added, removed } of changes) {
		lines += Math.min((added ?? 0) + (removed ?? 0), CONVERSATION_LIMITS.changeLines) + 1;
	}
	return lines;
}

/** The path a file has once all its changes are made. */
export function pathNow(file: ChangedFile): string {
	return file.changes.reduce((path, { movedTo }) => movedTo ?? path, file.path);
}
