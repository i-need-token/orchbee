import type { AccentColorId } from '@orchbee/design-tokens/accent-color';
import { terminalSettingsMessages, type MessageDescriptor } from '@orchbee/i18n';

/** Localized names of the ready theme colors. */
export const ACCENT_COLOR_NAME_MESSAGES: Readonly<Record<AccentColorId, MessageDescriptor>> = {
	amber: terminalSettingsMessages.accentColorNameAmber,
	clay: terminalSettingsMessages.accentColorNameClay,
	coral: terminalSettingsMessages.accentColorNameCoral,
	denim: terminalSettingsMessages.accentColorNameDenim,
	fern: terminalSettingsMessages.accentColorNameFern,
	ink: terminalSettingsMessages.accentColorNameInk,
	iris: terminalSettingsMessages.accentColorNameIris,
	jade: terminalSettingsMessages.accentColorNameJade,
	lagoon: terminalSettingsMessages.accentColorNameLagoon,
	rose: terminalSettingsMessages.accentColorNameRose,
	wisteria: terminalSettingsMessages.accentColorNameWisteria,
};
