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
	type KeyboardShortcutAssignedBindings,
} from './keyboard-shortcut-catalog';
import {
	createKeyboardShortcutBindings,
	type KeyboardShortcutOverride,
} from './keyboard-shortcut-overrides';
import {
	NO_KEYBOARD_SHORTCUT_YIELDS,
	keyboardShortcutBindingsAfterYields,
	personalKeyboardShortcutIds,
	type KeyboardShortcutResolution,
	type KeyboardShortcutShadows,
	type KeyboardShortcutYields,
} from './keyboard-shortcut-precedence';
import {
	createKeyboardShortcutScopedBindings,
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
const NO_SCOPES: readonly WorkbenchScopedShortcutScope[] = Object.freeze([]);

/** Where a binding stands in the scope walk, for meeting another binding. */
interface PlacedBinding {
	readonly exclusiveWith: string | undefined;
	readonly keys: string;
	/** The scope a press inside a narrower scope reaches it in; null where none ever does. */
	readonly reachedIn: WorkbenchScopedShortcutScope | null;
	/** The wider scopes a press inside its own scope reaches after it, narrowest first. */
	readonly reaches: readonly WorkbenchScopedShortcutScope[];
	readonly shortcutId: KeyboardShortcutAnyId;
	/** Where a press reaches it at its own step. */
	readonly spaces: readonly KeySpace[];
}

/**
 * What window and scoped overrides come to where the window lists the File Bar family's shortcuts
 * too. `recorded`, whose keys were just recorded, counts as the person's even when they are its
 * default.
 */
export function resolveKeyboardShortcutScopedBindings(
	platform: KeyboardShortcutPlatform,
	overrides: readonly KeyboardShortcutOverride[],
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	scopedOverrides: readonly KeyboardShortcutScopedOverride[],
	recorded?: KeyboardShortcutAnyId,
): KeyboardShortcutResolution {
	const assigned = createKeyboardShortcutBindings(platform, overrides);
	const placed = placeBindings(assigned, declarations, scopedOverrides, platform);
	const yields = findYields(
		placed,
		personalKeyboardShortcutIds([...overrides, ...scopedOverrides], recorded),
	);
	const holding =
		yields.size === 0 ? placed : placed.filter((binding) => !yields.has(binding.shortcutId));
	return {
		bindings: keyboardShortcutBindingsAfterYields(assigned, yields),
		conflict: findConflict(holding),
		scopedBindings: createKeyboardShortcutScopedBindings(
			declarations.filter((declaration) => !yields.has(declaration.shortcutId)),
			scopedOverrides,
		),
		shadows: findShadows(holding),
		yields,
	};
}

/** Every binding: the window's shortcuts in catalog order, then the File Bar family's in order. */
function placeBindings(
	assigned: KeyboardShortcutAssignedBindings,
	declarations: readonly KeyboardShortcutScopedDeclaration[],
	overrides: readonly KeyboardShortcutScopedOverride[],
	platform: KeyboardShortcutPlatform,
): readonly PlacedBinding[] {
	const placed = KEYBOARD_SHORTCUT_CATALOG.map((declaration): PlacedBinding => {
		// A shortcut that applies only while focus is in a terminal or its find bar; focus inside a
		// scope is never there, so no scope reaches it.
		const terminalOnly =
			declaration.scope === 'focused-terminal' || declaration.scope === 'focused-terminal-or-find';
		return {
			exclusiveWith: undefined,
			keys: keyboardShortcutChordKey(assigned[declaration.shortcutId], platform),
			reachedIn: terminalOnly ? null : 'shell',
			reaches: NO_SCOPES,
			shortcutId: declaration.shortcutId,
			spaces: terminalOnly ? TERMINAL_KEY_SPACES : WINDOW_KEY_SPACES,
		};
	});
	for (const declaration of declarations) {
		const { definition } = declaration;
		let spaces: readonly KeySpace[] = [definition.scope];
		if (definition.scope === 'shell') {
			spaces =
				definition.yieldsToTerminal === true ? OUTSIDE_TERMINAL_KEY_SPACES : WINDOW_KEY_SPACES;
		}
		placed.push({
			exclusiveWith: definition.exclusiveWith,
			keys: keyboardShortcutSequenceKey(
				keyboardShortcutScopedSequence(declaration, overrides),
				platform,
			),
			reachedIn: definition.scope,
			reaches: widerWorkbenchShortcutScopes(definition.scope),
			shortcutId: declaration.shortcutId,
			spaces,
		});
	}
	return placed;
}

/**
 * Whether one key press reaches two bindings on the same keys at the same step of the scope walk:
 * they share a key space, where the window scope holds every window shortcut as well, and neither
 * names the other as never offered together with it. A terminal's own shortcut and a window
 * shortcut that yields to terminals never reach the same press.
 */
function meetAtSameStep(first: PlacedBinding, second: PlacedBinding): boolean {
	return (
		first.spaces.some((space) => second.spaces.includes(space)) &&
		first.exclusiveWith !== second.shortcutId &&
		second.exclusiveWith !== first.shortcutId
	);
}

/** Whether a press inside `narrower`'s scope reaches `wider` once that scope binds nothing for it. */
function reachesAfter(narrower: PlacedBinding, wider: PlacedBinding): boolean {
	return wider.reachedIn !== null && narrower.reaches.includes(wider.reachedIn);
}

/** Bindings by their keys, each group in placement order. */
function groupByKeys(bindings: readonly PlacedBinding[]): ReadonlyMap<string, PlacedBinding[]> {
	const groups = new Map<string, PlacedBinding[]>();
	for (const binding of bindings) {
		const group = groups.get(binding.keys);
		if (group === undefined) groups.set(binding.keys, [binding]);
		else group.push(binding);
	}
	return groups;
}

/**
 * The defaults that give their keys up to a shortcut the person set, each with the first such
 * shortcut it meets: one a press reaches at the same step, which would be a conflict, or after the
 * default from a narrower scope, which would be a shadow over the person's keys.
 */
function findYields(
	placed: readonly PlacedBinding[],
	personal: ReadonlySet<KeyboardShortcutAnyId>,
): KeyboardShortcutYields {
	if (personal.size === 0) return NO_KEYBOARD_SHORTCUT_YIELDS;
	const holders = groupByKeys(placed.filter((binding) => personal.has(binding.shortcutId)));
	const yields = new Map<KeyboardShortcutAnyId, KeyboardShortcutAnyId>();
	for (const binding of placed) {
		if (personal.has(binding.shortcutId)) continue;
		const holder = holders
			.get(binding.keys)
			?.find((candidate) => meetAtSameStep(binding, candidate) || reachesAfter(binding, candidate));
		if (holder !== undefined) yields.set(binding.shortcutId, holder.shortcutId);
	}
	return yields;
}

/**
 * The first two bindings that hold keys and that one key press reaches at the same step of the
 * scope walk. A narrower scope's binding for a wider one's keys is a shadow, not a conflict.
 */
function findConflict(holding: readonly PlacedBinding[]): KeyboardShortcutResolution['conflict'] {
	const earlierByKeys = new Map<string, PlacedBinding[]>();
	for (const binding of holding) {
		const earlier = earlierByKeys.get(binding.keys);
		if (earlier === undefined) {
			earlierByKeys.set(binding.keys, [binding]);
			continue;
		}
		const first = earlier.find((other) => meetAtSameStep(other, binding));
		if (first !== undefined) {
			return { firstShortcutId: first.shortcutId, secondShortcutId: binding.shortcutId };
		}
		earlier.push(binding);
	}
	return null;
}

/** Each binding that holds keys a wider one holds too, with the nearest such wider binding. */
function findShadows(holding: readonly PlacedBinding[]): KeyboardShortcutShadows {
	const groups = groupByKeys(holding);
	const shadows = new Map<KeyboardShortcutAnyId, KeyboardShortcutAnyId>();
	for (const binding of holding) {
		const group = groups.get(binding.keys) ?? [];
		for (const scope of binding.reaches) {
			const wider = group.find((other) => other.reachedIn === scope);
			if (wider !== undefined) {
				shadows.set(binding.shortcutId, wider.shortcutId);
				break;
			}
		}
	}
	return shadows;
}
