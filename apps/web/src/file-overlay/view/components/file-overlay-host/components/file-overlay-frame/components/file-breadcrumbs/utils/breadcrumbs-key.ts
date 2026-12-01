import {
	matchesKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';

/** What a key asks of breadcrumbs; each is the VS Code command of the same name. */
export type BreadcrumbsKey = 'clear' | 'next' | 'previous' | 'reveal' | 'select';

/** Where the key is pressed: on a breadcrumb, in the folder one opened, or in a field there. */
export type BreadcrumbsKeyPlace = 'field' | 'folder' | 'row';

interface KeyBinding {
	readonly chord: KeyboardShortcutChord;
	readonly key: BreadcrumbsKey;
	readonly places: readonly BreadcrumbsKeyPlace[];
}

function bind(
	code: string,
	key: BreadcrumbsKey,
	places: readonly BreadcrumbsKeyPlace[],
	modifiers: KeyboardShortcutChord['modifiers'] = [],
): KeyBinding {
	return { chord: { code, modifiers }, key, places };
}

const ROW: readonly BreadcrumbsKeyPlace[] = ['row'];
const ROW_AND_FOLDER: readonly BreadcrumbsKeyPlace[] = ['folder', 'row'];

/** The modifier with which the arrows go from one breadcrumb to the next, its folder open or not. */
const ARROW_MODIFIERS: Readonly<
	Record<KeyboardShortcutPlatform, KeyboardShortcutChord['modifiers']>
> = { apple: ['alt'], standard: ['mod'] };

/** VS Code's keys of breadcrumbs; in the folder one opened, the list keeps the others for its rows. */
function bindings(platform: KeyboardShortcutPlatform): readonly KeyBinding[] {
	const arrows = ARROW_MODIFIERS[platform];
	return [
		bind('ArrowRight', 'next', ROW),
		bind('ArrowRight', 'next', ROW_AND_FOLDER, arrows),
		bind('ArrowLeft', 'previous', ROW),
		bind('ArrowLeft', 'previous', ROW_AND_FOLDER, arrows),
		bind('Enter', 'select', ROW),
		bind('ArrowDown', 'select', ROW),
		bind('Space', 'reveal', ROW),
		bind('Enter', 'reveal', ROW_AND_FOLDER, ['mod']),
		bind('Escape', 'clear', ['field', 'folder', 'row']),
	];
}

const KEYS: Readonly<Record<KeyboardShortcutPlatform, readonly KeyBinding[]>> = {
	apple: bindings('apple'),
	standard: bindings('standard'),
};

/** The chords breadcrumbs take from any wider owner while they have the keys. */
export const BREADCRUMBS_CHORDS: Readonly<
	Record<KeyboardShortcutPlatform, readonly KeyboardShortcutChord[]>
> = {
	apple: KEYS.apple.map(({ chord }) => chord),
	standard: KEYS.standard.map(({ chord }) => chord),
};

/** What a key press asks of breadcrumbs; null for one that is not theirs. */
export function breadcrumbsKey(
	event: KeyboardEvent,
	platform: KeyboardShortcutPlatform,
	place: BreadcrumbsKeyPlace,
): BreadcrumbsKey | null {
	if (event.isComposing || event.keyCode === 229) return null;
	const { altKey, ctrlKey, metaKey, shiftKey } = event;
	// A held key repeats its command, and the numeric pad's Enter counts as the other.
	const code = event.code === 'NumpadEnter' ? 'Enter' : event.code;
	const press = { altKey, code, ctrlKey, isComposing: false, metaKey, repeat: false, shiftKey };
	const bound = KEYS[platform].find(
		({ chord, places }) =>
			places.includes(place) && matchesKeyboardShortcutChord(press, chord, platform),
	);
	return bound?.key ?? null;
}
