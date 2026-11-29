import { keyboardShortcutSequenceKey } from '@orchbee/keyboard-shortcuts';
import { describe, expect, it } from 'vitest';

import { loadWorkbenchFileBarHost } from '../../../workbench';
import {
	defaultKeyboardShortcutBindings,
	KEYBOARD_SHORTCUT_CATALOG,
} from '../keyboard-shortcut-catalog';
import {
	findKeyboardShortcutScopedConflict,
	keyboardShortcutScopedDeclarations,
	normalizeKeyboardShortcutScopedSequence,
} from '../keyboard-shortcut-scoped-catalog';
import {
	replaceKeyboardShortcutScopedOverride,
	type KeyboardShortcutScopedDeclaration,
} from '../keyboard-shortcut-scoped-overrides';

const PLATFORMS = ['apple', 'standard'] as const;
/** The File Bar family's rows, which its host brings. */
const { scopedShortcuts } = await loadWorkbenchFileBarHost();

function exclusive(
	first: KeyboardShortcutScopedDeclaration,
	second: KeyboardShortcutScopedDeclaration,
): boolean {
	return (
		first.definition.exclusiveWith === second.shortcutId ||
		second.definition.exclusiveWith === first.shortcutId
	);
}

describe('keyboard shortcut scoped catalog', () => {
	it.each(PLATFORMS)(
		'gives %s scoped defaults that Settings could record and no key press reaches twice',
		(platform) => {
			const declarations = keyboardShortcutScopedDeclarations(scopedShortcuts, platform);
			expect(
				findKeyboardShortcutScopedConflict(
					defaultKeyboardShortcutBindings(platform),
					declarations,
					[],
					platform,
				),
			).toBeNull();
			const unrecordable = declarations.filter((declaration) => {
				const recorded = normalizeKeyboardShortcutScopedSequence(
					declaration,
					declaration.defaultSequence,
					platform,
				);
				return (
					recorded === null ||
					keyboardShortcutSequenceKey(recorded, platform) !==
						keyboardShortcutSequenceKey(declaration.defaultSequence, platform)
				);
			});
			expect(unrecordable.map((declaration) => declaration.shortcutId)).toEqual([]);
		},
	);

	it.each(PLATFORMS)(
		'lets two %s shortcuts share keys in one scope only when they are never offered together',
		(platform) => {
			const bindings = defaultKeyboardShortcutBindings(platform);
			const declarations = keyboardShortcutScopedDeclarations(scopedShortcuts, platform);
			const misjudged: string[] = [];
			for (const holder of declarations) {
				for (const taker of declarations) {
					if (taker === holder || taker.definition.scope !== holder.definition.scope) continue;
					const overrides = replaceKeyboardShortcutScopedOverride(
						[],
						taker.shortcutId,
						holder.defaultSequence,
					);
					const accepted =
						findKeyboardShortcutScopedConflict(bindings, declarations, overrides, platform) ===
						null;
					if (accepted !== exclusive(holder, taker)) {
						misjudged.push(`${taker.shortcutId} on the keys of ${holder.shortcutId}`);
					}
				}
			}
			expect(misjudged).toEqual([]);
		},
	);

	it.each(PLATFORMS)(
		'lets a %s window shortcut take the keys of a terminal shortcut only when it yields to terminals',
		(platform) => {
			const bindings = defaultKeyboardShortcutBindings(platform);
			const declarations = keyboardShortcutScopedDeclarations(scopedShortcuts, platform);
			const terminalShortcuts = KEYBOARD_SHORTCUT_CATALOG.filter(
				(shortcut) =>
					shortcut.scope === 'focused-terminal' || shortcut.scope === 'focused-terminal-or-find',
			);
			const terminalShortcutIds = new Set<string>(
				terminalShortcuts.map((shortcut) => shortcut.shortcutId),
			);
			const misjudged: string[] = [];
			for (const taker of declarations) {
				if (taker.definition.scope !== 'shell') continue;
				for (const terminal of terminalShortcuts) {
					const overrides = replaceKeyboardShortcutScopedOverride([], taker.shortcutId, [
						bindings[terminal.shortcutId],
					]);
					const conflict = findKeyboardShortcutScopedConflict(
						bindings,
						declarations,
						overrides,
						platform,
					);
					// One key press reaches a terminal's shortcut or a yielding one, never both; any other
					// window shortcut on those keys meets the terminal's in it.
					const misjudgedHere =
						taker.definition.yieldsToTerminal === true
							? conflict !== null &&
								(terminalShortcutIds.has(conflict.firstShortcutId) ||
									terminalShortcutIds.has(conflict.secondShortcutId))
							: conflict === null;
					if (misjudgedHere) {
						misjudged.push(`${taker.shortcutId} on the keys of ${terminal.shortcutId}`);
					}
				}
			}
			expect(misjudged).toEqual([]);
		},
	);
});
