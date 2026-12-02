import {
	keyboardShortcutSequenceKey,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { z } from 'zod';

import { KEYBOARD_SHORTCUT_IDS, isKeyboardShortcutId } from './keyboard-shortcut-catalog';
import {
	createKeyboardShortcutBindings,
	keyboardShortcutOverridesEqual,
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
	readStoredKeyboardShortcutOverrides,
	validateCurrentOverrides,
	writeKeyboardShortcutOverrides,
	type KeyboardShortcutStorage,
	type KeyboardShortcutStorageReadResult,
	type StoredKeyboardShortcutOverride,
} from './keyboard-shortcut-storage';

/**
 * Where the File Bar is offered, every override as steps. The v1 record of the window shortcuts is
 * written first beside it, so a window that reads only v1, as a release up to 0.1.0-beta.26 does,
 * keeps them, and nothing is migrated in place.
 */
const KEYBOARD_SHORTCUT_STEPS_STORAGE_KEY = 'orchbee:web:keyboard-shortcut-overrides:v2';
const NO_SCOPED_OVERRIDES: readonly KeyboardShortcutScopedOverride[] = Object.freeze([]);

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
 * bindings. A valid v1 record whose window overrides differ from v2's was written since by a window
 * that reads only v1, so its window overrides replace v2's, with v2's scoped overrides unless those
 * bring a conflict. Reading never writes, so both records stay as they were.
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
		return { ...defaultReadResult('read-failed'), scopedOverrides: NO_SCOPED_OVERRIDES };
	}
	if (serialized === null) {
		return {
			...readKeyboardShortcutOverrides(storage, platform),
			scopedOverrides: NO_SCOPED_OVERRIDES,
		};
	}
	const steps = readStoredSteps(serialized, scopedDeclarations, platform);
	if (steps.issue !== null) return steps;
	const windowRecord = readStoredKeyboardShortcutOverrides(storage, platform);
	if (
		windowRecord === null ||
		windowRecord.issue !== null ||
		keyboardShortcutOverridesEqual(windowRecord.overrides, steps.overrides, platform)
	) {
		return steps;
	}
	const bindings = createKeyboardShortcutBindings(platform, windowRecord.overrides);
	const conflicts = (scopedOverrides: readonly KeyboardShortcutScopedOverride[]): boolean =>
		findKeyboardShortcutScopedConflict(bindings, scopedDeclarations, scopedOverrides, platform) !==
		null;
	// Scoped overrides that bring a conflict yield to the window overrides set after them.
	const scopedOverrides =
		conflicts(steps.scopedOverrides) && !conflicts(NO_SCOPED_OVERRIDES)
			? NO_SCOPED_OVERRIDES
			: steps.scopedOverrides;
	return { issue: null, overrides: windowRecord.overrides, scopedOverrides };
}

/**
 * Writes the v1 record of the window shortcuts alone, then, once that is stored, the v2 record, so
 * v1 is never older than v2.
 */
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
	if (!writeKeyboardShortcutOverrides(storage, overrides)) return false;
	try {
		storage.setItem(
			KEYBOARD_SHORTCUT_STEPS_STORAGE_KEY,
			JSON.stringify({ overrides: entries, version: 2 }),
		);
	} catch {
		return false;
	}
	return true;
}

function readStoredSteps(
	serialized: string,
	scopedDeclarations: readonly KeyboardShortcutScopedDeclaration[],
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutStepsReadResult {
	const invalid = { ...defaultReadResult('invalid-record'), scopedOverrides: NO_SCOPED_OVERRIDES };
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
