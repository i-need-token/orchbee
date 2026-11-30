import { z } from 'zod';

const SAVE_CONFLICT_HELP_STORAGE_KEY = 'orchbee:file-saves:conflict-help:v1';
const StoredSaveConflictHelpSchema = z.strictObject({ hidden: z.literal(true) });

export type SaveConflictHelpStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Whether the person chose Don't Show Again on the card the save conflict's diff opens with, on this
 * device, as VS Code keeps that choice in its application storage; a record it cannot trust shows
 * the card.
 */
export function readSaveConflictHelpHidden(storage: SaveConflictHelpStorage | undefined): boolean {
	if (storage === undefined) return false;
	try {
		const serializedValue = storage.getItem(SAVE_CONFLICT_HELP_STORAGE_KEY);
		if (serializedValue === null) return false;
		return StoredSaveConflictHelpSchema.safeParse(JSON.parse(serializedValue)).success;
	} catch {
		return false;
	}
}

/** Keeps Don't Show Again; a write the device refuses leaves the card hidden for this run only. */
export function writeSaveConflictHelpHidden(storage: SaveConflictHelpStorage | undefined): void {
	if (storage === undefined) return;
	try {
		storage.setItem(SAVE_CONFLICT_HELP_STORAGE_KEY, JSON.stringify({ hidden: true }));
	} catch {
		// Device-local preference persistence is best effort and must not block the interface.
	}
}
