import {
	keyboardShortcutChordKey,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import type { WorkbenchScopedShortcutBinding } from '../../workbench';

import {
	KEYBOARD_SHORTCUT_CATALOG,
	findKeyboardShortcutConflict,
	type KeyboardShortcutAssignedBindings,
	type KeyboardShortcutBindings,
} from './keyboard-shortcut-catalog';
import {
	createKeyboardShortcutBindings,
	mapKeyboardShortcutBindings,
	type KeyboardShortcutOverride,
} from './keyboard-shortcut-overrides';
import type { KeyboardShortcutAnyId } from './keyboard-shortcut-scoped-overrides';

/**
 * Each default that has no keys while a shortcut the person set holds them, with that shortcut. A
 * shortcut the person set takes precedence over every default, as VS Code's user keybindings do,
 * and the default comes back once the person's shortcut leaves its keys.
 */
export type KeyboardShortcutYields = ReadonlyMap<KeyboardShortcutAnyId, KeyboardShortcutAnyId>;

/**
 * Each File Bar family shortcut that takes a wider binding's keys while focus is inside its scope,
 * with the nearest such binding.
 */
export type KeyboardShortcutShadows = ReadonlyMap<KeyboardShortcutAnyId, KeyboardShortcutAnyId>;

/** What the person's overrides come to. */
export interface KeyboardShortcutResolution {
	/** The keys each window shortcut has now. */
	readonly bindings: KeyboardShortcutBindings;
	/**
	 * Two shortcuts that one key press reaches at the same step. Only two the person set can meet,
	 * since a default yields to the person's and defaults never meet.
	 */
	readonly conflict: {
		readonly firstShortcutId: KeyboardShortcutAnyId;
		readonly secondShortcutId: KeyboardShortcutAnyId;
	} | null;
	/** The File Bar family's shortcuts that have keys now; none where the File Bar is not offered. */
	readonly scopedBindings: readonly WorkbenchScopedShortcutBinding[];
	readonly shadows: KeyboardShortcutShadows;
	readonly yields: KeyboardShortcutYields;
}

export const NO_KEYBOARD_SHORTCUT_YIELDS: KeyboardShortcutYields = new Map();
const NO_SCOPED_BINDINGS: readonly WorkbenchScopedShortcutBinding[] = Object.freeze([]);
const NO_SHADOWS: KeyboardShortcutShadows = new Map();

/**
 * What window overrides come to where the window lists only its own shortcuts. `recorded`, whose
 * keys were just recorded, counts as the person's even when they are its default.
 */
export function resolveKeyboardShortcutBindings(
	platform: KeyboardShortcutPlatform,
	overrides: readonly KeyboardShortcutOverride[],
	recorded?: KeyboardShortcutAnyId,
): KeyboardShortcutResolution {
	const assigned = createKeyboardShortcutBindings(platform, overrides);
	const yields = findKeyboardShortcutYields(
		assigned,
		personalKeyboardShortcutIds(overrides, recorded),
		platform,
	);
	const bindings = keyboardShortcutBindingsAfterYields(assigned, yields);
	return {
		bindings,
		conflict: findKeyboardShortcutConflict(bindings, platform),
		scopedBindings: NO_SCOPED_BINDINGS,
		shadows: NO_SHADOWS,
		yields,
	};
}

/** The shortcuts the person set: each with an override, and `recorded`. */
export function personalKeyboardShortcutIds(
	overrides: readonly { readonly shortcutId: KeyboardShortcutAnyId }[],
	recorded: KeyboardShortcutAnyId | undefined,
): ReadonlySet<KeyboardShortcutAnyId> {
	const personal = new Set(overrides.map((override) => override.shortcutId));
	if (recorded !== undefined) personal.add(recorded);
	return personal;
}

/**
 * The window defaults on the chord of a shortcut the person set. The window scope holds every
 * catalog chord once, so each yields to the first such shortcut in catalog order.
 */
function findKeyboardShortcutYields(
	bindings: KeyboardShortcutAssignedBindings,
	personal: ReadonlySet<KeyboardShortcutAnyId>,
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutYields {
	const holderByChord = new Map<string, KeyboardShortcutAnyId>();
	for (const { shortcutId } of KEYBOARD_SHORTCUT_CATALOG) {
		const key = keyboardShortcutChordKey(bindings[shortcutId], platform);
		if (personal.has(shortcutId) && !holderByChord.has(key)) holderByChord.set(key, shortcutId);
	}
	const yields = new Map<KeyboardShortcutAnyId, KeyboardShortcutAnyId>();
	if (holderByChord.size === 0) return yields;
	for (const { shortcutId } of KEYBOARD_SHORTCUT_CATALOG) {
		if (personal.has(shortcutId)) continue;
		const holder = holderByChord.get(keyboardShortcutChordKey(bindings[shortcutId], platform));
		if (holder !== undefined) yields.set(shortcutId, holder);
	}
	return yields;
}

/** The keys each window shortcut has once the defaults in `yields` leave theirs. */
export function keyboardShortcutBindingsAfterYields(
	bindings: KeyboardShortcutAssignedBindings,
	yields: KeyboardShortcutYields,
): KeyboardShortcutBindings {
	return yields.size === 0
		? bindings
		: mapKeyboardShortcutBindings((shortcutId) =>
				yields.has(shortcutId) ? null : bindings[shortcutId],
			);
}
