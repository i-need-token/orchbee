import {
	keyboardShortcutSequenceKey,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { z } from 'zod';

import { KEYBOARD_SHORTCUT_IDS, isKeyboardShortcutId } from './keyboard-shortcut-catalog';
import {
	createKeyboardShortcutBindings,
	type KeyboardShortcutOverride,
} from './keyboard-shortcut-overrides';
import {
	findKeyboardShortcutScopedConflict,
	normalizeKeyboardShortcutScopedSequence,
} from './keyboard-shortcut-scoped-catalog';
import {
	keyboardShortcutScopedDeclaration,
	type KeyboardShortcutScopedDeclaration,
	type KeyboardShortcutScopedOverride,
} from './keyboard-shortcut-scoped-overrides';
import {
	chordIsCanonical,
	defaultReadResult,
	readKeyboardShortcutOverrides,
	validateCurrentOverrides,
	writeKeyboardShortcutOverrides,
	type KeyboardShortcutStorage,
	type KeyboardShortcutStorageReadResult,
	type StoredKeyboardShortcutOverride,
} from './keyboard-shortcut-storage';

/**
 * Where the File Bar is offered, every override as steps. Until the release adopts it, the v1
 * record is still written beside it with the window shortcuts, so v1 stays complete for a window
 * that reads only v1, and nothing is migrated in place.
 */
const KEYBOARD_SHORTCUT_STEPS_STORAGE_KEY = 'orchbee:web:keyboard-shortcut-overrides:v2';

/** What a window that offers the File Bar restores: its window and its scoped overrides. */
export interface KeyboardShortcutStepsReadResult extends KeyboardShortcutStorageReadResult {
	readonly scopedOverrides: readonly KeyboardShortcutScopedOverride[];
}

const stepSchema = z.strictObject({
	code: z.string(),
	modifiers: z.array(z.enum(['alt', 'control', 'meta', 'mod', 'shift'])).max(5),
});
/** The v2 record, which holds at most one override for each shortcut this window lists. */
function storedKeyboardShortcutStepsSchema(scopedCount: number) {
	return z.strictObject({
		overrides: z
			.array(z.strictObject({ shortcutId: z.string(), steps: z.array(stepSchema).min(1).max(2) }))
			.max(KEYBOARD_SHORTCUT_IDS.length + scopedCount),
		version: z.literal(2),
	});
}

interface StoredKeyboardShortcutSteps {
	readonly shortcutId: string;
	readonly steps: readonly { readonly code: string; readonly modifiers: readonly string[] }[];
}

/**
 * Restores the overrides of a window that offers the File Bar, whose family's shortcuts are
 * `scopedDeclarations`: the v2 record when one exists, otherwise the v1 record read as one-step
 * bindings. Reading never writes, so v1 stays as it was.
 */
export function readKeyboardShortcutSteps(
	storage: KeyboardShortcutStorage,
	scopedDeclarations: readonly KeyboardShortcutScopedDeclaration[],
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStepsReadResult {
	let serialized: string | null;
	try {
		serialized = storage.getItem(KEYBOARD_SHORTCUT_STEPS_STORAGE_KEY);
	} catch {
		return { ...defaultReadResult('read-failed'), scopedOverrides: Object.freeze([]) };
	}
	if (serialized === null) {
		return {
			...readKeyboardShortcutOverrides(storage, platform),
			scopedOverrides: Object.freeze([]),
		};
	}
	return readStoredSteps(serialized, scopedDeclarations, platform);
}

/** Writes the v2 record, then the v1 record of the window shortcuts alone. */
export function writeKeyboardShortcutSteps(
	storage: KeyboardShortcutStorage,
	overrides: readonly KeyboardShortcutOverride[],
	scopedOverrides: readonly KeyboardShortcutScopedOverride[],
): boolean {
	const entries: StoredKeyboardShortcutSteps[] = [
		...overrides.map((override) => ({ shortcutId: override.shortcutId, steps: [override.chord] })),
		...scopedOverrides.map((override) => ({
			shortcutId: override.shortcutId,
			steps: [...override.sequence],
		})),
	].sort((left, right) => (left.shortcutId < right.shortcutId ? -1 : 1));
	try {
		storage.setItem(
			KEYBOARD_SHORTCUT_STEPS_STORAGE_KEY,
			JSON.stringify({ overrides: entries, version: 2 }),
		);
	} catch {
		return false;
	}
	return writeKeyboardShortcutOverrides(storage, overrides);
}

function readStoredSteps(
	serialized: string,
	scopedDeclarations: readonly KeyboardShortcutScopedDeclaration[],
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStepsReadResult {
	const invalid = { ...defaultReadResult('invalid-record'), scopedOverrides: Object.freeze([]) };
	try {
		const stepsSchema = storedKeyboardShortcutStepsSchema(scopedDeclarations.length);
		const parsed = stepsSchema.safeParse(JSON.parse(serialized));
		if (!parsed.success) return invalid;
		return validateCurrentSteps(parsed.data.overrides, scopedDeclarations, platform) ?? invalid;
	} catch {
		return invalid;
	}
}

function validateCurrentSteps(
	stored: readonly StoredKeyboardShortcutSteps[],
	scopedDeclarations: readonly KeyboardShortcutScopedDeclaration[],
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStepsReadResult | null {
	const windowOverrides: StoredKeyboardShortcutOverride[] = [];
	const scopedOverrides: KeyboardShortcutScopedOverride[] = [];
	let previousShortcutId: string | null = null;
	for (const entry of stored) {
		if (previousShortcutId !== null && previousShortcutId >= entry.shortcutId) return null;
		previousShortcutId = entry.shortcutId;
		const [step, secondStep] = entry.steps;
		if (isKeyboardShortcutId(entry.shortcutId)) {
			if (step === undefined || secondStep !== undefined) return null;
			windowOverrides.push({ chord: step, shortcutId: entry.shortcutId });
			continue;
		}
		const declaration = keyboardShortcutScopedDeclaration(scopedDeclarations, entry.shortcutId);
		if (declaration === undefined) return null;
		const sequence = normalizeKeyboardShortcutScopedSequence(declaration, entry.steps, platform);
		if (
			sequence === null ||
			!sequence.every((normalized, index) => {
				const original = entry.steps[index];
				return original !== undefined && chordIsCanonical(original, normalized);
			}) ||
			keyboardShortcutSequenceKey(sequence, platform) ===
				keyboardShortcutSequenceKey(declaration.defaultSequence, platform)
		) {
			return null;
		}
		scopedOverrides.push(Object.freeze({ sequence, shortcutId: declaration.shortcutId }));
	}
	const overrides = validateCurrentOverrides(windowOverrides, platform);
	if (overrides === null) return null;
	const frozenScoped = Object.freeze(scopedOverrides);
	return findKeyboardShortcutScopedConflict(
		createKeyboardShortcutBindings(platform, overrides),
		scopedDeclarations,
		frozenScoped,
		platform,
	) === null
		? { issue: null, overrides, scopedOverrides: frozenScoped }
		: null;
}
