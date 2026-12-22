import {
	formatKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutEvent,
} from '@orchbee/keyboard-shortcuts';

import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchWebPageCommand, WorkbenchWebPageKey } from '../types/workbench-web-pages';

/**
 * What a page key does: a command of the running page, closing it, or taking the person into the
 * page's own find or address field.
 */
type WebPageKeyCommand = WorkbenchWebPageCommand | 'close' | 'find' | 'focus-address';

interface WebPageKeyBinding {
	readonly chord: KeyboardShortcutChord;
	readonly command: WebPageKeyCommand;
}

function chord(
	code: string,
	modifiers: KeyboardShortcutChord['modifiers'] = ['mod'],
): KeyboardShortcutChord {
	return { code, modifiers };
}

/**
 * The keys Chrome binds the same on every platform. The zoom keys include every one of the window's
 * own, which would otherwise zoom a page without its address bar knowing.
 */
const SHARED_PAGE_KEYS: readonly WebPageKeyBinding[] = [
	{ chord: chord('KeyW'), command: 'close' },
	{ chord: chord('KeyL'), command: 'focus-address' },
	{ chord: chord('KeyR'), command: 'reload' },
	{ chord: chord('KeyF'), command: 'find' },
	{ chord: chord('Equal'), command: 'zoom-in' },
	{ chord: chord('Equal', ['mod', 'shift']), command: 'zoom-in' },
	{ chord: chord('NumpadAdd'), command: 'zoom-in' },
	{ chord: chord('Minus'), command: 'zoom-out' },
	{ chord: chord('Minus', ['mod', 'shift']), command: 'zoom-out' },
	{ chord: chord('NumpadSubtract'), command: 'zoom-out' },
	{ chord: chord('Digit0'), command: 'actual-size' },
	{ chord: chord('Numpad0'), command: 'actual-size' },
];

/**
 * A browser's page keys, as Chrome binds them. Back and forward leave out the Command-arrow keys a
 * Mac's text fields move by.
 */
const WEB_PAGE_KEYS: Readonly<Record<WorkbenchShortcutPlatform, readonly WebPageKeyBinding[]>> = {
	apple: [
		...SHARED_PAGE_KEYS,
		{ chord: chord('BracketLeft'), command: 'back' },
		{ chord: chord('BracketRight'), command: 'forward' },
		{ chord: chord('Digit0', ['mod', 'shift']), command: 'actual-size' },
	],
	standard: [
		...SHARED_PAGE_KEYS,
		{ chord: chord('ArrowLeft', ['alt']), command: 'back' },
		{ chord: chord('ArrowRight', ['alt']), command: 'forward' },
		{ chord: chord('F5', []), command: 'reload' },
		{ chord: chord('F4'), command: 'close' },
	],
};

/** A page in its Panel with its bars, its address and find fields among them. */
const WEB_PAGE_SELECTOR = '[data-slot="workbench-panel-page"]';

/**
 * Whether `event` is a page key pressed in a page's own bars or cards, which acts on that page there
 * as it does in the page, so the window's listener leaves it to the page.
 */
export function isWebPageBarKey(
	event: KeyboardEvent,
	platform: WorkbenchShortcutPlatform,
): boolean {
	return (
		event.target instanceof Element &&
		event.target.closest(WEB_PAGE_SELECTOR) !== null &&
		matchWebPageKey(event, platform) !== null
	);
}

const PAGE_KEY_PREFIX = 'page:';
const WINDOW_KEY_PREFIX = 'window:';

/** The page key `event` is, on this platform; null for any other key. */
export function matchWebPageKey(
	event: KeyboardShortcutEvent,
	platform: WorkbenchShortcutPlatform,
): WebPageKeyCommand | null {
	if (event.isComposing || event.keyCode === 229 || event.repeat) return null;
	const pressed = signature({
		alt: event.altKey,
		code: event.code,
		control: event.ctrlKey,
		meta: event.metaKey,
		shift: event.shiftKey,
	});
	return (
		WEB_PAGE_KEYS[platform].find(
			(binding) => signature(keyFlags(binding.chord, platform)) === pressed,
		)?.command ?? null
	);
}

/** The label of a page command's first key, as a menu row shows it; null where it has none. */
export function webPageKeyLabel(
	command: WebPageKeyCommand,
	platform: WorkbenchShortcutPlatform,
): string | null {
	const binding = WEB_PAGE_KEYS[platform].find((each) => each.command === command);
	return binding === undefined ? null : formatKeyboardShortcutChord(binding.chord, platform);
}

type KeyFlags = Pick<WorkbenchWebPageKey, 'alt' | 'code' | 'control' | 'meta' | 'shift'>;

function keyFlags(
	{ code, modifiers }: KeyboardShortcutChord,
	platform: WorkbenchShortcutPlatform,
): KeyFlags {
	const held = new Set(modifiers);
	const mod = held.has('mod');
	return {
		alt: held.has('alt'),
		code,
		control: held.has('control') || (mod && platform === 'standard'),
		meta: held.has('meta') || (mod && platform === 'apple'),
		shift: held.has('shift'),
	};
}

function signature({ alt, code, control, meta, shift }: KeyFlags): string {
	return [code, alt && 'alt', control && 'control', meta && 'meta', shift && 'shift']
		.filter((part) => part !== false)
		.join('+');
}

/** Whether a key leaves typing alone: it holds Control, Command or Option, or is a function key. */
function leavesTyping({ alt, code, control, meta }: KeyFlags): boolean {
	return alt || control || meta || /^F(?:[1-9]|1\d|2[0-4])$/u.test(code);
}

/** How many keys Main takes in one list. */
const MAXIMUM_KEYS = 512;

/**
 * The page keys that give the keyboard back to the window: those that take the person into the page's
 * find or address field, and the one after which the page no longer holds it.
 */
const GIVES_KEYBOARD_BACK: ReadonlySet<WebPageKeyCommand> = new Set([
	'close',
	'find',
	'focus-address',
]);

/**
 * The keys the window keeps while a page has the keyboard: the page keys, which act on that page,
 * then each of the window's own chords no page key holds, which give the keyboard back to the window
 * and act there as pressed in it.
 */
export function webPageKeys(
	platform: WorkbenchShortcutPlatform,
	windowChords: Iterable<KeyboardShortcutChord>,
): WorkbenchWebPageKey[] {
	const keys: WorkbenchWebPageKey[] = [];
	const held = new Set<string>();
	for (const { chord: bound, command } of WEB_PAGE_KEYS[platform]) {
		const flags = keyFlags(bound, platform);
		const id = signature(flags);
		if (held.has(id)) continue;
		held.add(id);
		keys.push({
			...flags,
			keyId: `${PAGE_KEY_PREFIX}${command}`,
			takesKeyboard: GIVES_KEYBOARD_BACK.has(command),
		});
	}
	for (const bound of windowChords) {
		const flags = keyFlags(bound, platform);
		const id = signature(flags);
		if (held.has(id) || !leavesTyping(flags) || keys.length >= MAXIMUM_KEYS) continue;
		held.add(id);
		keys.push({ ...flags, keyId: `${WINDOW_KEY_PREFIX}${id}`, takesKeyboard: true });
	}
	return keys;
}

/** What a kept key Main reports means: a page command, or one of the window's chords. */
export function readWebPageKey(
	keyId: string,
	keys: readonly WorkbenchWebPageKey[],
):
	| { readonly command: WebPageKeyCommand; readonly kind: 'page' }
	| { readonly key: WorkbenchWebPageKey; readonly kind: 'window' }
	| null {
	const key = keys.find((each) => each.keyId === keyId);
	if (key === undefined) return null;
	if (keyId.startsWith(WINDOW_KEY_PREFIX)) return { key, kind: 'window' };
	const command = keyId.slice(PAGE_KEY_PREFIX.length);
	const binding = WEB_PAGE_KEYS.apple
		.concat(WEB_PAGE_KEYS.standard)
		.find((each) => each.command === command);
	return binding === undefined ? null : { command: binding.command, kind: 'page' };
}
