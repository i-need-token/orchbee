import {
	KEYBOARD_SHORTCUT_SEQUENCE_LEADER,
	keyboardShortcutChordKey,
	keyboardShortcutSequenceKey,
	normalizeKeyboardShortcutSequence,
	type KeyboardShortcutPlatform,
	type KeyboardShortcutSequence,
} from '@orchbee/keyboard-shortcuts';
import {
	widerWorkbenchShortcutScopes,
	workbenchScopeAdmitsSequences,
	workbenchScopedShortcutRule,
	type WorkbenchScopedShortcutDefinition,
	type WorkbenchScopedShortcutEntry,
	type WorkbenchScopedShortcutScope,
} from '../../workbench';

import {
	KEYBOARD_SHORTCUT_CATALOG,
	type KeyboardShortcutBindings,
	type KeyboardShortcutScope,
} from './keyboard-shortcut-catalog';
import {
	keyboardShortcutScopedDeclaration,
	keyboardShortcutScopedSequence,
	type KeyboardShortcutAnyId,
	type KeyboardShortcutScopedDeclaration,
	type KeyboardShortcutScopedOverride,
} from './keyboard-shortcut-scoped-overrides';

/**
 * The scoped shortcuts that exist on `platform`, in the Workbench's declaration order, from the rows
 * the File Bar's host brings.
 */
export function keyboardShortcutScopedDeclarations(
	entries: readonly WorkbenchScopedShortcutEntry[],
	platform: KeyboardShortcutPlatform,
): readonly KeyboardShortcutScopedDeclaration[] {
	return Object.freeze(
		entries.flatMap((definition) => {
			const defaults: WorkbenchScopedShortcutDefinition['defaults'] = definition.defaults;
			const defaultSequence = defaults[platform];
			return defaultSequence === undefined
				? []
				: [
						Object.freeze({
							defaultSequence,
							definition,
							recording: Object.freeze({
								rule: workbenchScopedShortcutRule(definition.scope),
								sequences: workbenchScopeAdmitsSequences(definition.scope),
							}),
							shortcutId: definition.shortcutId,
						}),
					];
		}),
	);
}

/**
 * Validates keys for a scoped shortcut under its scope's rule. Where a scope admits no sequence, or
 * where a lone `Mod+K` would always start one, the keys could never match and are refused.
 */
export function normalizeKeyboardShortcutScopedSequence(
	declaration: KeyboardShortcutScopedDeclaration,
	input: unknown,
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutSequence | null {
	const { rule, sequences } = declaration.recording;
	const sequence = normalizeKeyboardShortcutSequence(input, platform, rule);
	if (sequence === null) return null;
	if (!sequences) return sequence.length === 1 ? sequence : null;
	return sequence.length === 2 ||
		keyboardShortcutChordKey(sequence[0], platform) !==
			keyboardShortcutChordKey(KEYBOARD_SHORTCUT_SEQUENCE_LEADER, platform)
		? sequence
		: null;
}

/**
 * Where a key press reaches a binding: inside a scope that registers, or at window scope with focus
 * in a terminal (`terminal`) or anywhere else (`shell`).
 */
type KeySpace = WorkbenchScopedShortcutScope | 'terminal';

const WINDOW_KEY_SPACES: readonly KeySpace[] = Object.freeze(['shell', 'terminal']);
const TERMINAL_KEY_SPACES: readonly KeySpace[] = Object.freeze(['terminal']);
const OUTSIDE_TERMINAL_KEY_SPACES: readonly KeySpace[] = Object.freeze(['shell']);

/** Whether a window shortcut applies only while focus is in a terminal or its find bar. */
function terminalOnly(scope: KeyboardShortcutScope): boolean {
	return scope === 'focused-terminal' || scope === 'focused-terminal-or-find';
}

/** Where a scoped shortcut's key presses reach it. */
function scopedKeySpaces(definition: WorkbenchScopedShortcutDefinition): readonly KeySpace[] {
	if (definition.scope !== 'shell') return [definition.scope];
	return definition.yieldsToTerminal === true ? OUTSIDE_TERMINAL_KEY_SPACES : WINDOW_KEY_SPACES;
}

/**
 * Two bindings conflict when one key press reaches both at the same step of the scope walk: the
 * same keys in the same scope, where the window scope holds every window shortcut as well, unless
 * one names the other as never offered together with it. A terminal's own shortcut and a window
 * shortcut that yields to terminals never reach the same press. A narrower scope's binding for a
 * wider one's keys is a shadow, not a conflict.
 */
export function findKeyboardShortcutScopedConflict(
	bindings: KeyboardShortcutBindings,
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	overrides: readonly KeyboardShortcutScopedOverride[],
	platform: KeyboardShortcutPlatform,
): {
	readonly firstShortcutId: KeyboardShortcutAnyId;
	readonly secondShortcutId: KeyboardShortcutAnyId;
} | null {
	const holdersByKey = new Map<string, readonly KeyboardShortcutAnyId[]>();
	const hold = (key: string, shortcutId: KeyboardShortcutAnyId): void => {
		holdersByKey.set(key, [...(holdersByKey.get(key) ?? []), shortcutId]);
	};
	for (const declaration of KEYBOARD_SHORTCUT_CATALOG) {
		const chordKey = keyboardShortcutChordKey(bindings[declaration.shortcutId], platform);
		const spaces = terminalOnly(declaration.scope) ? TERMINAL_KEY_SPACES : WINDOW_KEY_SPACES;
		for (const space of spaces) hold(scopedKey(space, chordKey), declaration.shortcutId);
	}
	for (const declaration of declarations) {
		const sequenceKey = keyboardShortcutSequenceKey(
			keyboardShortcutScopedSequence(declaration, overrides),
			platform,
		);
		const keys = scopedKeySpaces(declaration.definition).map((space) =>
			scopedKey(space, sequenceKey),
		);
		const firstShortcutId = keys
			.flatMap((key) => holdersByKey.get(key) ?? [])
			.find((holder) => !scopedShortcutsExclusive(declarations, declaration, holder));
		if (firstShortcutId !== undefined) {
			return { firstShortcutId, secondShortcutId: declaration.shortcutId };
		}
		for (const key of keys) hold(key, declaration.shortcutId);
	}
	return null;
}

/** Whether either of two shortcuts names the other as never offered together with it. */
function scopedShortcutsExclusive(
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	declaration: KeyboardShortcutScopedDeclaration,
	otherShortcutId: KeyboardShortcutAnyId,
): boolean {
	return (
		declaration.definition.exclusiveWith === otherShortcutId ||
		keyboardShortcutScopedDeclaration(declarations, otherShortcutId)?.definition.exclusiveWith ===
			declaration.shortcutId
	);
}

/**
 * The wider binding whose keys `declaration` takes while focus is inside its scope, if any. Focus
 * inside a scope is never in a terminal, so a terminal's own shortcut is never taken.
 */
export function findKeyboardShortcutScopedShadow(
	bindings: KeyboardShortcutBindings,
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	overrides: readonly KeyboardShortcutScopedOverride[],
	declaration: KeyboardShortcutScopedDeclaration,
	platform: KeyboardShortcutPlatform,
): KeyboardShortcutAnyId | null {
	const key = keyboardShortcutSequenceKey(
		keyboardShortcutScopedSequence(declaration, overrides),
		platform,
	);
	for (const scope of widerWorkbenchShortcutScopes(declaration.definition.scope)) {
		const wider = declarations.find(
			(candidate) =>
				candidate.definition.scope === scope &&
				keyboardShortcutSequenceKey(
					keyboardShortcutScopedSequence(candidate, overrides),
					platform,
				) === key,
		);
		if (wider !== undefined) return wider.shortcutId;
		if (scope !== 'shell') continue;
		const windowShortcut = KEYBOARD_SHORTCUT_CATALOG.find(
			(candidate) =>
				!terminalOnly(candidate.scope) &&
				keyboardShortcutChordKey(bindings[candidate.shortcutId], platform) === key,
		);
		if (windowShortcut !== undefined) return windowShortcut.shortcutId;
	}
	return null;
}

function scopedKey(space: KeySpace, keys: string): string {
	return `${space}\u0000${keys}`;
}
