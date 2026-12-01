import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { SearchBoxHistory } from '../../../../model';
import type { SearchBoxElement } from '../../../search-box-element';
import { movesBetweenLines } from '../utils/movesBetweenLines';

interface SearchBoxHistoryOptions {
	/** Undefined for a box without one. */
	readonly history: SearchBoxHistory | undefined;
	readonly onChange: (value: string) => void;
}

interface SearchBoxHistoryView {
	/** The text the keys came to, which a screen reader hears; empty before they came to any. */
	readonly announcement: string;
	/** Takes Up and Down, with Alt too, which go through the history ahead of the box's lines. */
	readonly onKeyDown: (event: React.KeyboardEvent<SearchBoxElement>) => void;
}

/**
 * VS Code's keys for a history box: Up fills it with the text before, Down with the text after, and
 * past the newest Down empties it, each as typing would.
 */
export function useSearchBoxHistory({
	history,
	onChange,
}: SearchBoxHistoryOptions): SearchBoxHistoryView {
	const intl = useOrchbeeIntl();
	const [announced, setAnnounced] = React.useState({ history, text: '' });
	// Another Workspace's history announced nothing yet.
	if (announced.history !== history) setAnnounced({ history, text: '' });
	const onKeyDown = (event: React.KeyboardEvent<SearchBoxElement>): void => {
		const up = event.key === 'ArrowUp';
		if (
			history === undefined ||
			(!up && event.key !== 'ArrowDown') ||
			event.defaultPrevented ||
			event.nativeEvent.isComposing ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey
		) {
			return;
		}
		const box = event.currentTarget;
		if (!event.altKey && movesBetweenLines(box, up)) return;
		event.preventDefault();
		const text = up ? history.previous(box.value) : history.next(box.value);
		if (text === null) return;
		if (text !== box.value) onChange(text);
		const cleared = text === '' ? intl.formatMessage(fileSearchMessages.viewClearedInput) : text;
		setAnnounced({ history, text: cleared });
	};
	return { announcement: announced.text, onKeyDown };
}
