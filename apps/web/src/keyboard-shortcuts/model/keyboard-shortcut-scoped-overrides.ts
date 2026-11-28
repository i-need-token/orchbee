import {
	keyboardShortcutSequenceKey,
	type KeyboardShortcutChordRule,
	type KeyboardShortcutPlatform,
	type KeyboardShortcutSequence,
} from '@orchbee/keyboard-shortcuts';
import type {
	WorkbenchScopedShortcutBinding,
	WorkbenchScopedShortcutDefinition,
	WorkbenchScopedShortcutId,
} from '../../workbench';

import type { KeyboardShortcutId } from './keyboard-shortcut-catalog';

/**
 * How Settings records a scoped shortcut's keys: the chord rule of its scope, and whether `Mod+K`
 * starts a sequence there.
 */
interface KeyboardShortcutScopedRecording {
	readonly rule: KeyboardShortcutChordRule;
	readonly sequences: boolean;
}

/**
 * A File Bar family shortcut as Settings lists it on one platform. It exists only where the File
 * Bar's host brings its row, and only on a platform its definition gives a default.
 */
export interface KeyboardShortcutScopedDeclaration {
	readonly defaultSequence: KeyboardShortcutSequence;
	readonly definition: WorkbenchScopedShortcutDefinition;
	readonly recording: KeyboardShortcutScopedRecording;
	readonly shortcutId: WorkbenchScopedShortcutId;
}

/** The person's own keys for one scoped shortcut; a default is never stored. */
export interface KeyboardShortcutScopedOverride {
	readonly sequence: KeyboardShortcutSequence;
	readonly shortcutId: WorkbenchScopedShortcutId;
}

/** Any shortcut a conflict or a shadow can name: a window shortcut or a scoped one. */
export type KeyboardShortcutAnyId = KeyboardShortcutId | WorkbenchScopedShortcutId;

export function keyboardShortcutScopedDeclaration(
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	shortcutId: string,
): KeyboardShortcutScopedDeclaration | undefined {
	return declarations.find((declaration) => declaration.shortcutId === shortcutId);
}

export function keyboardShortcutScopedSequence(
	declaration: KeyboardShortcutScopedDeclaration,
	overrides: readonly KeyboardShortcutScopedOverride[],
): KeyboardShortcutSequence {
	return (
		overrides.find((override) => override.shortcutId === declaration.shortcutId)?.sequence ??
		declaration.defaultSequence
	);
}

export function createKeyboardShortcutScopedBindings(
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	overrides: readonly KeyboardShortcutScopedOverride[],
): readonly WorkbenchScopedShortcutBinding[] {
	return Object.freeze(
		declarations.map((declaration) =>
			Object.freeze({
				definition: declaration.definition,
				sequence: keyboardShortcutScopedSequence(declaration, overrides),
			}),
		),
	);
}

/** Replaces or removes one override, keeping the list ordered by shortcut ID. */
export function replaceKeyboardShortcutScopedOverride(
	overrides: readonly KeyboardShortcutScopedOverride[],
	shortcutId: WorkbenchScopedShortcutId,
	sequence: KeyboardShortcutSequence | null,
): readonly KeyboardShortcutScopedOverride[] {
	const next = overrides.filter((override) => override.shortcutId !== shortcutId);
	if (sequence !== null) next.push(Object.freeze({ sequence, shortcutId }));
	return Object.freeze(next.sort(byShortcutId));
}

export function keyboardShortcutScopedOverridesEqual(
	left: readonly KeyboardShortcutScopedOverride[],
	right: readonly KeyboardShortcutScopedOverride[],
	platform: KeyboardShortcutPlatform,
): boolean {
	return (
		left.length === right.length &&
		left.every((override, index) => {
			const other = right[index];
			return (
				other !== undefined &&
				other.shortcutId === override.shortcutId &&
				keyboardShortcutSequenceKey(other.sequence, platform) ===
					keyboardShortcutSequenceKey(override.sequence, platform)
			);
		})
	);
}

function byShortcutId(
	left: KeyboardShortcutScopedOverride,
	right: KeyboardShortcutScopedOverride,
): number {
	if (left.shortcutId === right.shortcutId) return 0;
	return left.shortcutId < right.shortcutId ? -1 : 1;
}
