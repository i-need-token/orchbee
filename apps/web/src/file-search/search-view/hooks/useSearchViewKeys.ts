import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	formatKeyboardShortcutChord,
	matchesKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import type * as React from 'react';
import { flushSync } from 'react-dom';

import type { VirtualTreeModel } from '../../../virtual-tree';
import type { TextSearchInput } from '../../model';
import type { SearchBoxElement } from '../../search-widgets';
import type { FileTextSearch, TextSearchReplaceBox } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';

type SearchViewKey =
	| 'caseSensitive'
	| 'nextInput'
	| 'preserveCase'
	| 'previousInput'
	| 'regex'
	| 'toggleDetails'
	| 'wholeWord';

type SearchToggle = 'caseSensitive' | 'preserveCase' | 'regex' | 'wholeWord';

const chordOn = (
	code: string,
	modifiers: KeyboardShortcutChord['modifiers'],
): Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>> => ({
	apple: { code, modifiers },
	standard: { code, modifiers },
});

/**
 * The Search view's fixed keys, VS Code's while its view has focus, like Enter and Escape in its
 * boxes. Apple adds Command to the toggles because Option with a letter types a character there.
 */
const SEARCH_VIEW_KEYS: Readonly<
	Record<SearchViewKey, Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>>>
> = {
	caseSensitive: {
		apple: { code: 'KeyC', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyC', modifiers: ['alt'] },
	},
	nextInput: chordOn('ArrowDown', ['mod']),
	preserveCase: {
		apple: { code: 'KeyP', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyP', modifiers: ['alt'] },
	},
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
/** The keys of these that the File Bar binds too, which VS Code's view keeps while it has focus. */
const YIELDS: Readonly<Record<KeyboardShortcutPlatform, readonly KeyboardShortcutChord[]>> = {
	apple: [SEARCH_VIEW_KEYS.regex.apple],
	standard: [],
};
const KEYS: readonly SearchViewKey[] = [
	'caseSensitive',
	'wholeWord',
	'regex',
	'preserveCase',
	'nextInput',
	'previousInput',
	'toggleDetails',
];

interface SearchViewKeysOptions {
	readonly detailsShown: boolean;
	readonly excludesBoxReference: React.RefObject<HTMLInputElement | null>;
	readonly includesBoxReference: React.RefObject<HTMLInputElement | null>;
	readonly input: TextSearchInput;
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	readonly platform: KeyboardShortcutPlatform;
	readonly replace: TextSearchReplaceBox;
	readonly replaceBoxReference: React.RefObject<HTMLTextAreaElement | null>;
	readonly search: FileTextSearch | null;
	readonly searchBoxReference: React.RefObject<HTMLTextAreaElement | null>;
	readonly setDetailsShown: (shown: boolean) => void;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
}

interface SearchViewKeys {
	/** The toggles' keys as their tooltips show them. */
	readonly labels: Readonly<Record<SearchToggle, string>>;
	/** Takes the view's keys ahead of its boxes and its results. */
	readonly onKeyDownCapture: (event: React.KeyboardEvent<HTMLElement>) => void;
	/** VS Code's Toggle Search Details: it shows them with the keys in files to include, or hides them. */
	readonly toggleDetails: () => void;
	/** The view's keys that the File Bar around it binds too. */
	readonly yields: readonly KeyboardShortcutChord[];
}

function focusBox(box: SearchBoxElement | null): void {
	box?.focus({ preventScroll: true });
	box?.select();
}

/**
 * The keys VS Code's Search view answers while it has focus. Match Case, Match Whole Word and Use
 * Regular Expression toggle and search at once, except that on a Mac Match Case leaves its key to a
 * focused file or folder row, and Preserve Case toggles where the view replaces. Mod+Down moves from
 * the search box to the replace box while it shows, from either to files to include while the
 * details show, else to the results, from files to include to files to exclude and from there to the
 * results, which select a row if none is; Mod+Up moves back, from the results only on their first
 * row. Mod+Shift+J toggles the details.
 */
export function useSearchViewKeys({
	detailsShown,
	excludesBoxReference,
	includesBoxReference,
	input,
	model,
	platform,
	replace,
	replaceBoxReference,
	search,
	searchBoxReference,
	setDetailsShown,
	treeReference,
}: SearchViewKeysOptions): SearchViewKeys {
	const replaceShown = search?.replaces === true && replace.shown;
	/** VS Code's `focus(true, true)`: the replace box while it shows, else the search box. */
	const focusSearchOrReplace = (): void => {
		focusBox(replaceShown ? replaceBoxReference.current : searchBoxReference.current);
	};
	const showDetails = (): void => {
		// The boxes are hidden until the details show, and a hidden box takes no focus.
		flushSync(() => setDetailsShown(true));
	};
	const toggleDetails = useMemoizedFn(() => {
		if (detailsShown) {
			setDetailsShown(false);
			focusBox(searchBoxReference.current);
			return;
		}
		showDetails();
		focusBox(includesBoxReference.current);
	});
	// VS Code's `selectTreeIfNotSelected`: the results take the keys, and without a selected row the
	// row after the focused one, or the first, is focused and selected.
	const selectTree = (): boolean => {
		const tree = treeReference.current;
		if (tree === null || model === null) return false;
		tree.focus({ preventScroll: true });
		if (model.selection.size > 0 || model.rowCount === 0) return true;
		const focus = model.focus === null ? -1 : model.indexOf(model.focus);
		const index = Math.min(focus + 1, model.rowCount - 1);
		const { key } = model.rowAt(index);
		model.setFocus(key);
		model.setAnchor(key);
		model.setSelection([key]);
		model.reveal(key);
		return true;
	};
	const focusedRow = (): SearchTreeItem | null => {
		if (model === null || model.focus === null) return null;
		const index = model.indexOf(model.focus);
		return index < 0 ? null : model.rowAt(index).element;
	};
	const toggle = (option: Exclude<SearchToggle, 'preserveCase'>): boolean => {
		if (search === null) return false;
		search.update({ ...input, [option]: !input[option] }, 'now');
		return true;
	};
	const leaveSearchOrReplace = (): void => {
		if (detailsShown) focusBox(includesBoxReference.current);
		else selectTree();
	};
	const run = (key: SearchViewKey, target: EventTarget | null): boolean => {
		const inTree = target instanceof Node && treeReference.current?.contains(target) === true;
		switch (key) {
			case 'caseSensitive': {
				const row = inTree ? focusedRow() : null;
				if (platform === 'apple' && (row?.kind === 'file' || row?.kind === 'folder')) return false;
				return toggle(key);
			}
			case 'regex':
			case 'wholeWord':
				return toggle(key);
			case 'preserveCase':
				if (search?.replaces !== true) return false;
				search.setReplace({ ...replace, preserveCase: !replace.preserveCase });
				return true;
			case 'toggleDetails':
				toggleDetails();
				return true;
			case 'nextInput':
				if (target === searchBoxReference.current) {
					if (replaceShown) focusBox(replaceBoxReference.current);
					else leaveSearchOrReplace();
					return true;
				}
				if (target === replaceBoxReference.current) {
					leaveSearchOrReplace();
					return true;
				}
				if (target === includesBoxReference.current) {
					focusBox(excludesBoxReference.current);
					return true;
				}
				return target === excludesBoxReference.current && selectTree();
			case 'previousInput': {
				if (target === replaceBoxReference.current) {
					focusBox(searchBoxReference.current);
					return true;
				}
				if (target === includesBoxReference.current) {
					focusSearchOrReplace();
					return true;
				}
				if (target === excludesBoxReference.current) {
					focusBox(includesBoxReference.current);
					return true;
				}
				const first = model === null || model.rowCount === 0 ? null : model.rowAt(0).key;
				if (!inTree || first === null || model?.focus !== first) return false;
				if (detailsShown) focusBox(excludesBoxReference.current);
				else focusSearchOrReplace();
				return true;
			}
		}
	};
	const onKeyDownCapture = useMemoizedFn((event: React.KeyboardEvent<HTMLElement>) => {
		if (event.defaultPrevented) return;
		const key = KEYS.find((candidate) =>
			matchesKeyboardShortcutChord(
				event.nativeEvent,
				SEARCH_VIEW_KEYS[candidate][platform],
				platform,
			),
		);
		if (key === undefined || !run(key, event.target)) return;
		event.preventDefault();
		event.stopPropagation();
	});
	const label = (option: SearchToggle): string =>
		formatKeyboardShortcutChord(SEARCH_VIEW_KEYS[option][platform], platform);
	return {
		labels: {
			caseSensitive: label('caseSensitive'),
			preserveCase: label('preserveCase'),
			regex: label('regex'),
			wholeWord: label('wholeWord'),
		},
		onKeyDownCapture,
		toggleDetails,
		yields: YIELDS[platform],
	};
}
