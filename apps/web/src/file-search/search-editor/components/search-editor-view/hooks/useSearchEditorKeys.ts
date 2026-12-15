import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	formatKeyboardShortcutChord,
	matchesKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import type { KeyboardEvent, RefObject } from 'react';

import { useWorkbenchKeyboardScope } from '../../../../../workbench-keyboard-scopes';
import type { SearchEditorModel } from '../../../model';

type SearchEditorToggle = 'caseSensitive' | 'regex' | 'wholeWord';
type SearchEditorKey = SearchEditorToggle | 'nextInput' | 'previousInput' | 'toggleDetails';

const chordOn = (
	code: string,
	modifiers: KeyboardShortcutChord['modifiers'],
): Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>> => ({
	apple: { code, modifiers },
	standard: { code, modifiers },
});

/**
 * The search editor's fixed keys, as the Search view has them. Apple adds Command to the toggles
 * because Option with a letter types a character there.
 */
const SEARCH_EDITOR_KEYS: Readonly<
	Record<SearchEditorKey, Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>>>
> = {
	caseSensitive: {
		apple: { code: 'KeyC', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyC', modifiers: ['alt'] },
	},
	nextInput: chordOn('ArrowDown', ['mod']),
	previousInput: chordOn('ArrowUp', ['mod']),
	regex: {
		apple: { code: 'KeyR', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyR', modifiers: ['alt'] },
	},
	toggleDetails: chordOn('KeyJ', ['mod', 'shift']),
	wholeWord: {
		apple: { code: 'KeyW', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyW', modifiers: ['alt'] },
	},
};
/** The search box's keys that the File Bar around the overlay binds too, which VS Code's box keeps. */
const SEARCH_BOX_YIELDS: Readonly<
	Record<KeyboardShortcutPlatform, readonly KeyboardShortcutChord[]>
> = {
	apple: [SEARCH_EDITOR_KEYS.regex.apple],
	standard: [],
};
const KEYS: readonly SearchEditorKey[] = [
	'caseSensitive',
	'wholeWord',
	'regex',
	'nextInput',
	'previousInput',
	'toggleDetails',
];

interface SearchEditorKeysOptions {
	/** The scope the editor's Actions register in, where the overlay's shortcuts in its boxes run them. */
	readonly actionScope: ActionScope;
	readonly excludesBoxReference: RefObject<HTMLInputElement | null>;
	readonly includesBoxReference: RefObject<HTMLInputElement | null>;
	readonly model: SearchEditorModel;
	readonly platform: KeyboardShortcutPlatform;
	readonly searchBoxReference: RefObject<HTMLTextAreaElement | null>;
}

interface SearchEditorKeys {
	/** The keys as tooltips show them. */
	readonly labels: Readonly<Record<SearchEditorToggle | 'toggleDetails', string>>;
	/** Takes the Escape that nothing inside the editor took. */
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	/** Takes the editor's keys ahead of its boxes and its results. */
	readonly onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * The keys VS Code's search editor answers while it has focus. In the search box Match Case, Match
 * Whole Word and Use Regular Expression toggle. Mod+Down moves from the search box to files to
 * include while the details show, else to the results, from files to include to files to exclude,
 * and from there to the results; Mod+Up moves back, from the search box to the results.
 * Mod+Shift+J toggles the details. Escape moves to the search box from anywhere else in the editor.
 */
export function useSearchEditorKeys({
	actionScope,
	excludesBoxReference,
	includesBoxReference,
	model,
	platform,
	searchBoxReference,
}: SearchEditorKeysOptions): SearchEditorKeys {
	useWorkbenchKeyboardScope(searchBoxReference, {
		actionScope,
		kind: 'file-overlay',
		yields: SEARCH_BOX_YIELDS[platform],
	});
	const move = (
		target: EventTarget,
		direction: 'nextInput' | 'previousInput',
	): 'excludes' | 'includes' | 'results' | 'search' | null => {
		const next = direction === 'nextInput';
		switch (target) {
			case searchBoxReference.current:
				return next && model.getState().boxes.showDetails ? 'includes' : 'results';
			case includesBoxReference.current:
				return next ? 'excludes' : 'search';
			case excludesBoxReference.current:
				return next ? 'results' : 'includes';
			default:
				return null;
		}
	};
	const take = (key: SearchEditorKey, target: EventTarget): boolean => {
		switch (key) {
			case 'caseSensitive':
			case 'regex':
			case 'wholeWord':
				if (target !== searchBoxReference.current) return false;
				model.toggle(key);
				return true;
			case 'nextInput':
			case 'previousInput': {
				const to = move(target, key);
				if (to === null) return false;
				model.focus(to, true);
				return true;
			}
			case 'toggleDetails':
				model.update({ showDetails: !model.getState().boxes.showDetails });
				return true;
		}
	};
	const onKeyDownCapture = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		if (event.defaultPrevented) return;
		const key = KEYS.find((candidate) =>
			matchesKeyboardShortcutChord(
				event.nativeEvent,
				SEARCH_EDITOR_KEYS[candidate][platform],
				platform,
			),
		);
		if (key === undefined || !take(key, event.target)) return;
		event.preventDefault();
		event.stopPropagation();
	});
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		if (
			event.key !== 'Escape' ||
			event.defaultPrevented ||
			event.nativeEvent.isComposing ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			event.target === searchBoxReference.current
		) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		model.focus('search', true);
	});
	const label = (key: SearchEditorKey): string =>
		formatKeyboardShortcutChord(SEARCH_EDITOR_KEYS[key][platform], platform);
	return {
		labels: {
			caseSensitive: label('caseSensitive'),
			regex: label('regex'),
			toggleDetails: label('toggleDetails'),
			wholeWord: label('wholeWord'),
		},
		onKeyDown,
		onKeyDownCapture,
	};
}
