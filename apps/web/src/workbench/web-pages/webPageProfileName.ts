import { webPageMessages, type IntlShape } from '@orchbee/i18n';

import type { PanelWebProfile } from '../components/workbench-panel-workspace/model/panel-workspace-state';

/**
 * The name a page's browser profile goes by where it is named: none for the Default one, which
 * every page starts with, nor for a profile the catalog has not named yet.
 */
export function webPageProfileName(profile: PanelWebProfile, intl: IntlShape): string | null {
	switch (profile.kind) {
		case 'default':
			return null;
		case 'named':
			return profile.name === '' ? null : profile.name;
		case 'temporary':
			return intl.formatMessage(webPageMessages.temporaryProfile);
	}
}
