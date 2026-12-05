import { TERMINAL_SETTINGS_CATEGORIES } from '../constants/terminal-settings-categories';
import type { TerminalSettingsSurfaceProps } from '../types/terminal-settings-surface';

/** What the host wires that decides which categories and rows the Settings window shows. */
export type TerminalSettingsAvailability = Pick<
	TerminalSettingsSurfaceProps,
	| 'about'
	| 'fileBarOffered'
	| 'macosTerminalInputSettingsController'
	| 'terminalDefaultSettingsControl'
	| 'terminalFeedbackSettingsController'
	| 'terminalInteractionSettingsController'
	| 'terminalLaunchProfileClient'
>;

/**
 * The categories the Settings window shows, in navigation order: each that needs a host control
 * shows with it, and Machines once the machines are first reported.
 */
export function shownTerminalSettingsCategories(
	availability: TerminalSettingsAvailability,
	machinesReported: boolean,
): typeof TERMINAL_SETTINGS_CATEGORIES {
	const terminalAvailable =
		availability.terminalInteractionSettingsController !== undefined ||
		availability.terminalDefaultSettingsControl !== undefined ||
		availability.terminalLaunchProfileClient !== undefined ||
		availability.macosTerminalInputSettingsController !== undefined;
	return TERMINAL_SETTINGS_CATEGORIES.filter(
		(definition) =>
			(definition.id !== 'terminal' || terminalAvailable) &&
			(definition.id !== 'file-bar' || availability.fileBarOffered === true) &&
			(definition.id !== 'notifications' ||
				availability.terminalFeedbackSettingsController !== undefined) &&
			(definition.id !== 'machines' || machinesReported) &&
			(definition.id !== 'about' || availability.about !== undefined),
	);
}
