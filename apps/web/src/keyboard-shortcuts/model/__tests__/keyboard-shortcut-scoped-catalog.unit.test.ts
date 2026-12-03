import { keyboardShortcutSequenceKey } from '@orchbee/keyboard-shortcuts';
import { describe, expect, it } from 'vitest';

import { loadWorkbenchFileBarHost } from '../../../workbench';
import {
	defaultKeyboardShortcutBindings,
	KEYBOARD_SHORTCUT_CATALOG,
} from '../keyboard-shortcut-catalog';
import {
	keyboardShortcutScopedDeclarations,
	normalizeKeyboardShortcutScopedSequence,
	resolveKeyboardShortcutScopedBindings,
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
				resolveKeyboardShortcutScopedBindings(platform, [], declarations, []).conflict,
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
		'lets two %s shortcuts hold the same keys in one scope only when they are never offered together',
		(platform) => {
			const declarations = keyboardShortcutScopedDeclarations(scopedShortcuts, platform);
			const misjudged: string[] = [];
			for (const holder of declarations) {
				const sameScope = declarations.filter(
					(other) => other !== holder && other.definition.scope === holder.definition.scope,
				);
				// Each shortcut never offered with the holder, and one other: any other meets it alike.
				const takers = [
					...sameScope.filter((other) => exclusive(holder, other)),
					...sameScope.filter((other) => !exclusive(holder, other)).slice(0, 1),
				];
				for (const taker of takers) {
					const taken = replaceKeyboardShortcutScopedOverride(
						[],
						taker.shortcutId,
						holder.defaultSequence,
					);
					// The holder's default gives its keys up unless the two are never offered together.
					const yielding = resolveKeyboardShortcutScopedBindings(platform, [], declarations, taken);
					// Set by the person too, the holder's keys are refused unless the same holds.
					const both = resolveKeyboardShortcutScopedBindings(
						platform,
						[],
						declarations,
						replaceKeyboardShortcutScopedOverride(taken, holder.shortcutId, holder.defaultSequence),
					);
					if (
						yielding.conflict !== null ||
						yielding.yields.has(holder.shortcutId) === exclusive(holder, taker) ||
						(both.conflict === null) !== exclusive(holder, taker)
					) {
						misjudged.push(`${taker.shortcutId} on the keys of ${holder.shortcutId}`);
					}
				}
			}
			expect(misjudged).toEqual([]);
		},
	);

	it.each(PLATFORMS)(
		'leaves each %s terminal shortcut its keys beside a window shortcut set on them only when that one yields to terminals',
		(platform) => {
			const bindings = defaultKeyboardShortcutBindings(platform);
			const declarations = keyboardShortcutScopedDeclarations(scopedShortcuts, platform);
			const terminalShortcuts = KEYBOARD_SHORTCUT_CATALOG.filter(
				(shortcut) =>
					shortcut.scope === 'focused-terminal' || shortcut.scope === 'focused-terminal-or-find',
			);
			const misjudged: string[] = [];
			for (const taker of declarations) {
				if (taker.definition.scope !== 'shell') continue;
				for (const terminal of terminalShortcuts) {
					const { conflict, yields } = resolveKeyboardShortcutScopedBindings(
						platform,
						[],
						declarations,
						replaceKeyboardShortcutScopedOverride([], taker.shortcutId, [
							bindings[terminal.shortcutId],
						]),
					);
					// One key press reaches a terminal's shortcut or a yielding one, never both; any other
					// window shortcut on those keys meets the terminal's in it.
					if (
						conflict !== null ||
						yields.has(terminal.shortcutId) === (taker.definition.yieldsToTerminal === true)
					) {
						misjudged.push(`${taker.shortcutId} on the keys of ${terminal.shortcutId}`);
					}
				}
			}
			expect(misjudged).toEqual([]);
		},
	);
});
