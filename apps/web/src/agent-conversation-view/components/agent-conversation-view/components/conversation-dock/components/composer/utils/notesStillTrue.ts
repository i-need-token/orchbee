import type { ComposerNote } from '../types/composer-parts';

/**
 * The notes that still say what is true, the same array where all do. One about what stands in the
 * way counts as seen once `stands` says it stands, and leaves once seen and no longer standing: the
 * Agent can refuse for what the box has yet to read, so a note it has not seen stand stays. One
 * about what happened once stays.
 */
export function notesStillTrue(
	notes: readonly ComposerNote[],
	stands: (note: ComposerNote) => boolean,
): readonly ComposerNote[] {
	let changed = false;
	const kept: ComposerNote[] = [];
	for (const note of notes) {
		const standing = note.cause === null || stands(note);
		if (standing && !note.seen && note.cause !== null) {
			kept.push({ ...note, seen: true });
			changed = true;
		} else if (!standing && note.seen) changed = true;
		else kept.push(note);
	}
	return changed ? kept : notes;
}
