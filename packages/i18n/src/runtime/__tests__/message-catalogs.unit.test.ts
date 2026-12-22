import { describe, expect, it } from 'vitest';

import { enUSMessages } from '../../locales';
import { getOrchbeeMessages, registerOrchbeeCatalogs } from '../message-catalogs';

describe('getOrchbeeMessages', () => {
	it('shows English for a message or a whole catalog that a locale lacks', () => {
		expect(getOrchbeeMessages('de-DE')).toEqual(enUSMessages);

		registerOrchbeeCatalogs({ 'de-DE': { 'workbench.search.empty.settings': 'Keine' } });
		expect(getOrchbeeMessages('de-DE')).toEqual({
			...enUSMessages,
			'workbench.search.empty.settings': 'Keine',
		});
	});
});
