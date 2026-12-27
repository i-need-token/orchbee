import type { ConversationFileChange } from '../../../../agent-conversation-model';
import type { ConversationFilePassage } from '../../../agent-conversation-view-ports';
import { diffLines } from './diffLines';

/**
 * What a file's changes left in it, in the order they were made, by which the file opens where it
 * changed. A change names none where it wrote the whole file, only took lines out with nothing left
 * around them, or is not at hand.
 */
export function changedPassages(
	changes: readonly ConversationFileChange[],
): readonly ConversationFilePassage[] {
	const passages: ConversationFilePassage[] = [];
	for (const { change, diff } of changes) {
		if (change === 'created' || diff?.kind !== 'inline') continue;
		let left: string[] = [];
		let changed: number | null = null;
		const end = (): void => {
			if (changed !== null && left.join('').trim() !== '') {
				passages.push({ line: Math.min(changed, left.length - 1), text: left.join('\n') });
			}
			left = [];
			changed = null;
		};
		for (const { kind, text } of diffLines(diff.text)) {
			if (kind === 'hunk') {
				end();
				continue;
			}
			if (kind !== 'context') changed ??= left.length;
			if (kind !== 'removed') left.push(text);
		}
		end();
	}
	return passages;
}
