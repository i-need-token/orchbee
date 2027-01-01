import type { UserSettingsFailure } from '../../../../user-settings';

/** One text of the settings file that a row edits, for every repository or for one. */
export interface WorktreeField {
	/** Why its last change did not land; null also where the page says so for all its rows. */
	readonly failure: UserSettingsFailure | null;
	readonly modified: boolean;
	readonly readOnly: boolean;
	/** Null takes the default back. */
	readonly save: (value: string | null) => void;
	readonly value: string;
}
