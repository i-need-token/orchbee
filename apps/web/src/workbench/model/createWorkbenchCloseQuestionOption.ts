import type { ActionConfirmationOption } from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import { isSettingsFileReadOnly, readSetting, type UserSettingsControl } from '../../user-settings';

const ASKS = 'terminal.confirm_close';

/** Reads the box as a question opens; undefined while the question offers none. */
export type WorkbenchCloseQuestionOption = () => ActionConfirmationOption | undefined;

/**
 * "Don't ask again" in the question before a Tab, a Panel, a child terminal, or a content closes: it
 * turns off the setting Ask before closing, which these closes follow in every Client. Without that
 * setting, or a settings file that can take the change, the box could not keep its word, so the
 * question offers none.
 */
export function createWorkbenchCloseQuestionOption(
	settings: UserSettingsControl | undefined,
	/** The answer was not kept, so the next close asks again. */
	onNotSaved: () => void,
): WorkbenchCloseQuestionOption {
	return () => {
		const snapshot = settings?.getSnapshot().snapshot ?? null;
		if (
			settings === undefined ||
			snapshot === null ||
			!Object.hasOwn(snapshot.values, ASKS) ||
			!readSetting(snapshot, ASKS) ||
			isSettingsFileReadOnly(snapshot)
		) {
			return undefined;
		}
		return {
			choose: () => {
				void settings.set(ASKS, false).then((result) => {
					if (result.kind !== 'current' && result.kind !== 'edited') onNotSaved();
				});
			},
			description: workbenchMessages.closeStopAskingEffect,
			label: workbenchMessages.closeStopAsking,
		};
	};
}
