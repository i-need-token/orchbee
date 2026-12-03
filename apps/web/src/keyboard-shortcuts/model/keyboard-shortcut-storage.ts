import {
	keyboardShortcutChordKey,
	normalizeKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { z } from 'zod';

import {
	KEYBOARD_SHORTCUT_IDS,
	defaultKeyboardShortcutBindings,
	isKeyboardShortcutId,
} from './keyboard-shortcut-catalog';
import type { KeyboardShortcutOverride } from './keyboard-shortcut-overrides';
import { resolveKeyboardShortcutBindings } from './keyboard-shortcut-precedence';

const KEYBOARD_SHORTCUT_STORAGE_KEY = 'orchbee:web:keyboard-shortcut-overrides:v1';

export type KeyboardShortcutPersistenceIssue = 'invalid-record' | 'read-failed' | 'write-failed';

export interface KeyboardShortcutStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export interface KeyboardShortcutStorageReadResult {
	readonly issue: Exclude<KeyboardShortcutPersistenceIssue, 'write-failed'> | null;
	readonly overrides: readonly KeyboardShortcutOverride[];
}

const chordSchema = z.strictObject({
	code: z.string(),
	modifiers: z
		.array(z.enum(['alt', 'control', 'meta', 'mod', 'shift']))
		.min(1)
		.max(5),
});
const storedKeyboardShortcutOverridesSchema = z.strictObject({
	overrides: z
		.array(z.strictObject({ chord: chordSchema, shortcutId: z.string() }))
		.max(KEYBOARD_SHORTCUT_IDS.length),
	version: z.literal(1),
});

export interface StoredKeyboardShortcutOverride {
	readonly chord: { readonly code: string; readonly modifiers: readonly string[] };
	readonly shortcutId: string;
}

export function readKeyboardShortcutOverrides(
	storage: KeyboardShortcutStorage,
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStorageReadResult {
	return readStoredKeyboardShortcutOverrides(storage, platform) ?? defaultReadResult(null);
}

/** The v1 record as `readKeyboardShortcutOverrides` reads it, or null when none is stored. */
export function readStoredKeyboardShortcutOverrides(
	storage: KeyboardShortcutStorage,
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStorageReadResult | null {
	let serialized: string | null;
	try {
		serialized = storage.getItem(KEYBOARD_SHORTCUT_STORAGE_KEY);
	} catch {
		return defaultReadResult('read-failed');
	}
	return serialized === null ? null : readStoredOverrides(serialized, platform);
}

export function writeKeyboardShortcutOverrides(
	storage: KeyboardShortcutStorage,
	overrides: readonly KeyboardShortcutOverride[],
): boolean {
	try {
		storage.setItem(
			KEYBOARD_SHORTCUT_STORAGE_KEY,
			JSON.stringify({
				overrides: overrides.map((override) => ({
					chord: override.chord,
					shortcutId: override.shortcutId,
				})),
				version: 1,
			}),
		);
		return true;
	} catch {
		return false;
	}
}

function readStoredOverrides(
	serialized: string,
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStorageReadResult {
	try {
		const parsed = storedKeyboardShortcutOverridesSchema.safeParse(JSON.parse(serialized));
		if (!parsed.success) return defaultReadResult('invalid-record');
		const overrides = validateCurrentOverrides(parsed.data.overrides, platform);
		return overrides === null ? defaultReadResult('invalid-record') : { issue: null, overrides };
	} catch {
		return defaultReadResult('invalid-record');
	}
}

/**
 * The window overrides a stored record holds, or null when it is invalid. Keys that have since
 * become the shortcut's own default leave it at its default; only two overrides on one chord
 * conflict, since every default on a chord the person set gives it up.
 */
export function validateCurrentOverrides(
	storedOverrides: readonly StoredKeyboardShortcutOverride[],
	platform: KeyboardShortcutPlatform,
): readonly KeyboardShortcutOverride[] | null {
	const overrides: KeyboardShortcutOverride[] = [];
	let previousShortcutId: string | null = null;
	const defaults = defaultKeyboardShortcutBindings(platform);
	for (const stored of storedOverrides) {
		if (
			!isKeyboardShortcutId(stored.shortcutId) ||
			(previousShortcutId !== null && previousShortcutId >= stored.shortcutId)
		) {
			return null;
		}
		previousShortcutId = stored.shortcutId;
		const normalized = normalizeKeyboardShortcutChord(stored.chord, platform);
		if (normalized === null || !chordIsCanonical(stored.chord, normalized)) return null;
		if (
			keyboardShortcutChordKey(normalized, platform) !==
			keyboardShortcutChordKey(defaults[stored.shortcutId], platform)
		) {
			overrides.push(Object.freeze({ chord: normalized, shortcutId: stored.shortcutId }));
		}
	}
	const frozenOverrides = Object.freeze(overrides);
	return resolveKeyboardShortcutBindings(platform, frozenOverrides).conflict === null
		? frozenOverrides
		: null;
}

export function chordIsCanonical(
	stored: { readonly code: string; readonly modifiers: readonly string[] },
	normalized: KeyboardShortcutChord,
): boolean {
	return (
		stored.code === normalized.code &&
		stored.modifiers.length === normalized.modifiers.length &&
		stored.modifiers.every((modifier, index) => modifier === normalized.modifiers[index])
	);
}

export function defaultReadResult(
	issue: KeyboardShortcutStorageReadResult['issue'],
): KeyboardShortcutStorageReadResult {
	return { issue, overrides: Object.freeze([]) };
}
