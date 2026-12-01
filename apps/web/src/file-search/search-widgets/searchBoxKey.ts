import type { KeyboardEvent } from 'react';

import type { SearchBoxElement } from './search-box-element';

/** Enter and Escape without modifiers, which every box of VS Code's search widgets answers alike. */
export function searchBoxKey(event: KeyboardEvent<SearchBoxElement>): 'Enter' | 'Escape' | null {
	if (
		event.nativeEvent.isComposing ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.shiftKey
	) {
		return null;
	}
	return event.key === 'Enter' || event.key === 'Escape' ? event.key : null;
}
