import {
	keyboardShortcutChordKey,
	keyboardShortcutSequenceKey,
	normalizeKeyboardShortcutChord,
	type KeyboardShortcutPlatform,
	type KeyboardShortcutSequence,
} from '@orchbee/keyboard-shortcuts';

import type { ProjectedTerminalShortcutBindingSource } from '../../projected-terminal-keyboard-shortcuts';
import type {
	WorkbenchScopedShortcutBinding,
	WorkbenchScopedShortcutEntry,
	WorkbenchScopedShortcutId,
} from '../../workbench';
import {
	defaultKeyboardShortcutBindings,
	KEYBOARD_SHORTCUT_CATALOG,
	type KeyboardShortcutBindings,
	type KeyboardShortcutDeclaration,
	type KeyboardShortcutId,
} from './keyboard-shortcut-catalog';
import {
	keyboardShortcutOverridesEqual,
	replaceKeyboardShortcutOverride,
	type KeyboardShortcutOverride,
} from './keyboard-shortcut-overrides';
import {
	resolveKeyboardShortcutBindings,
	type KeyboardShortcutResolution,
	type KeyboardShortcutShadows,
	type KeyboardShortcutYields,
} from './keyboard-shortcut-precedence';
import {
	keyboardShortcutScopedDeclaration,
	keyboardShortcutScopedOverridesEqual,
	replaceKeyboardShortcutScopedOverride,
	type KeyboardShortcutAnyId,
	type KeyboardShortcutScopedDeclaration,
	type KeyboardShortcutScopedOverride,
} from './keyboard-shortcut-scoped-overrides';
import type { KeyboardShortcutScopedRules } from './keyboard-shortcut-scoped-rules';
import {
	readKeyboardShortcutOverrides,
	writeKeyboardShortcutOverrides,
	type KeyboardShortcutPersistenceIssue,
	type KeyboardShortcutStorage,
} from './keyboard-shortcut-storage';
import { KeyboardShortcutWriteQueue } from './KeyboardShortcutWriteQueue';

export interface KeyboardShortcutSettingsSnapshot {
	/** The keys each window shortcut has now; a default that yields has none. */
	readonly bindings: KeyboardShortcutBindings;
	readonly overrides: readonly KeyboardShortcutOverride[];
	readonly persistenceIssue: KeyboardShortcutPersistenceIssue | null;
	/**
	 * The File Bar family's shortcuts that have keys now; none where the File Bar is not offered.
	 */
	readonly scopedBindings: readonly WorkbenchScopedShortcutBinding[];
	readonly scopedOverrides: readonly KeyboardShortcutScopedOverride[];
	/**
	 * Each File Bar family shortcut that takes a wider binding's keys while focus is inside its
	 * scope, with the nearest such binding.
	 */
	readonly shadows: KeyboardShortcutShadows;
	/** Each default that has no keys while a shortcut the person set holds them, with that shortcut. */
	readonly yields: KeyboardShortcutYields;
}

interface KeyboardShortcutConflict {
	readonly conflictingShortcutId: KeyboardShortcutAnyId;
	readonly sequence: KeyboardShortcutSequence;
	readonly shortcutId: KeyboardShortcutAnyId;
}

type KeyboardShortcutUpdateResult =
	| { readonly kind: 'applied-and-saved' }
	| { readonly kind: 'applied-session-only' }
	| { readonly conflict: KeyboardShortcutConflict; readonly kind: 'conflict' }
	| { readonly kind: 'disposed' }
	| { readonly kind: 'invalid' }
	| { readonly kind: 'unchanged' };

interface KeyboardShortcutSettingsControllerOptions {
	readonly platform: KeyboardShortcutPlatform;
	/**
	 * The File Bar family's shortcuts, which the File Bar's host brings where the window offers it,
	 * and the rules that load with them. Only with them does it list them and keep the v2 record
	 * beside v1; a release reads and writes v1 alone.
	 */
	readonly scopedShortcuts?:
		| {
				readonly entries: readonly WorkbenchScopedShortcutEntry[];
				readonly rules: KeyboardShortcutScopedRules;
		  }
		| undefined;
	readonly storage: KeyboardShortcutStorage;
	/** The shortcuts of actions this window never offers, which it leaves out of its list. */
	readonly unoffered?: ReadonlySet<KeyboardShortcutId> | undefined;
}

type Listener = () => void;

const NO_SCOPED_DECLARATIONS: readonly KeyboardShortcutScopedDeclaration[] = Object.freeze([]);
const NO_SCOPED_OVERRIDES: readonly KeyboardShortcutScopedOverride[] = Object.freeze([]);

export class KeyboardShortcutSettingsController implements ProjectedTerminalShortcutBindingSource {
	/** The shortcuts this window lists and offers, in catalog order. */
	readonly declarations: readonly KeyboardShortcutDeclaration[];
	/** The File Bar family's shortcuts this window lists; none without the File Bar. */
	readonly scopedDeclarations: readonly KeyboardShortcutScopedDeclaration[];
	readonly #listeners = new Set<Listener>();
	readonly #platform: KeyboardShortcutPlatform;
	readonly #persistence = new KeyboardShortcutWriteQueue();
	/** The rules for the File Bar family's shortcuts, which come with them; none without the File Bar. */
	readonly #scopedRules: KeyboardShortcutScopedRules | undefined;
	readonly #storage: KeyboardShortcutStorage;
	#disposed = false;
	#revision = 0;
	#snapshot: KeyboardShortcutSettingsSnapshot;

	constructor({
		platform,
		scopedShortcuts,
		storage,
		unoffered,
	}: KeyboardShortcutSettingsControllerOptions) {
		this.declarations =
			unoffered === undefined
				? KEYBOARD_SHORTCUT_CATALOG
				: KEYBOARD_SHORTCUT_CATALOG.filter(({ shortcutId }) => !unoffered.has(shortcutId));
		this.#scopedRules = scopedShortcuts?.rules;
		this.scopedDeclarations =
			scopedShortcuts === undefined
				? NO_SCOPED_DECLARATIONS
				: scopedShortcuts.rules.declarations(scopedShortcuts.entries, platform);
		this.#platform = platform;
		this.#storage = storage;
		const restored =
			scopedShortcuts === undefined
				? {
						...readKeyboardShortcutOverrides(storage, platform),
						scopedOverrides: NO_SCOPED_OVERRIDES,
					}
				: scopedShortcuts.rules.readSteps(storage, this.scopedDeclarations, platform);
		this.#snapshot = createSnapshot(
			this.#resolve(restored.overrides, restored.scopedOverrides),
			restored.overrides,
			restored.scopedOverrides,
			restored.issue,
		);
	}

	current = (): KeyboardShortcutBindings => this.#snapshot.bindings;

	getSnapshot = (): KeyboardShortcutSettingsSnapshot => this.#snapshot;

	subscribe = (listener: Listener): (() => void) => {
		if (this.#disposed) return () => undefined;
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	setShortcut(shortcutId: KeyboardShortcutId, input: unknown): KeyboardShortcutUpdateResult {
		if (this.#disposed) return { kind: 'disposed' };
		const chord = normalizeKeyboardShortcutChord(input, this.#platform);
		if (chord === null) return { kind: 'invalid' };
		const defaultChord = defaultKeyboardShortcutBindings(this.#platform)[shortcutId];
		const isDefault =
			keyboardShortcutChordKey(chord, this.#platform) ===
			keyboardShortcutChordKey(defaultChord, this.#platform);
		const overrides = replaceKeyboardShortcutOverride(
			this.#snapshot.overrides,
			shortcutId,
			isDefault ? null : chord,
		);
		return this.#apply(shortcutId, [chord], overrides, this.#snapshot.scopedOverrides, true);
	}

	resetShortcut(shortcutId: KeyboardShortcutId): KeyboardShortcutUpdateResult {
		if (this.#disposed) return { kind: 'disposed' };
		const overrides = replaceKeyboardShortcutOverride(this.#snapshot.overrides, shortcutId, null);
		return this.#apply(
			shortcutId,
			[defaultKeyboardShortcutBindings(this.#platform)[shortcutId]],
			overrides,
			this.#snapshot.scopedOverrides,
			false,
		);
	}

	/** Sets a File Bar family shortcut's keys: one chord under its scope's rule, or a sequence. */
	setScopedShortcut(
		shortcutId: WorkbenchScopedShortcutId,
		input: unknown,
	): KeyboardShortcutUpdateResult {
		if (this.#disposed) return { kind: 'disposed' };
		const declaration = this.#scopedDeclaration(shortcutId);
		if (declaration === undefined || this.#scopedRules === undefined) return { kind: 'invalid' };
		const sequence = this.#scopedRules.normalize(declaration, input, this.#platform);
		if (sequence === null) return { kind: 'invalid' };
		const isDefault =
			keyboardShortcutSequenceKey(sequence, this.#platform) ===
			keyboardShortcutSequenceKey(declaration.defaultSequence, this.#platform);
		const scopedOverrides = replaceKeyboardShortcutScopedOverride(
			this.#snapshot.scopedOverrides,
			shortcutId,
			isDefault ? null : sequence,
		);
		return this.#apply(shortcutId, sequence, this.#snapshot.overrides, scopedOverrides, true);
	}

	resetScopedShortcut(shortcutId: WorkbenchScopedShortcutId): KeyboardShortcutUpdateResult {
		if (this.#disposed) return { kind: 'disposed' };
		const declaration = this.#scopedDeclaration(shortcutId);
		if (declaration === undefined) return { kind: 'invalid' };
		const scopedOverrides = replaceKeyboardShortcutScopedOverride(
			this.#snapshot.scopedOverrides,
			shortcutId,
			null,
		);
		return this.#apply(
			shortcutId,
			declaration.defaultSequence,
			this.#snapshot.overrides,
			scopedOverrides,
			false,
		);
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#revision += 1;
		this.#persistence.dispose();
		this.#listeners.clear();
	}

	#scopedDeclaration(shortcutId: string): KeyboardShortcutScopedDeclaration | undefined {
		return keyboardShortcutScopedDeclaration(this.scopedDeclarations, shortcutId);
	}

	/**
	 * What overrides come to. `recorded`, whose keys were just recorded, counts as the person's even
	 * when they are its default and so stored nowhere.
	 */
	#resolve(
		overrides: readonly KeyboardShortcutOverride[],
		scopedOverrides: readonly KeyboardShortcutScopedOverride[],
		recorded?: KeyboardShortcutAnyId,
	): KeyboardShortcutResolution {
		return this.#scopedRules === undefined
			? resolveKeyboardShortcutBindings(this.#platform, overrides, recorded)
			: this.#scopedRules.resolve(
					this.#platform,
					overrides,
					this.scopedDeclarations,
					scopedOverrides,
					recorded,
				);
	}

	/**
	 * Applies overrides unless keys just recorded meet another shortcut the person set. Every default
	 * they meet gives its keys up instead, so a reset never conflicts.
	 */
	#apply(
		shortcutId: KeyboardShortcutAnyId,
		sequence: KeyboardShortcutSequence,
		overrides: readonly KeyboardShortcutOverride[],
		scopedOverrides: readonly KeyboardShortcutScopedOverride[],
		recorded: boolean,
	): KeyboardShortcutUpdateResult {
		// What applies is what a later read restores, where keys recorded as their own default are not
		// the person's.
		const resolution = this.#resolve(overrides, scopedOverrides);
		const conflictPair = recorded
			? this.#resolve(overrides, scopedOverrides, shortcutId).conflict
			: resolution.conflict;
		if (conflictPair !== null) {
			const conflictingShortcutId =
				conflictPair.firstShortcutId === shortcutId
					? conflictPair.secondShortcutId
					: conflictPair.firstShortcutId;
			return {
				conflict: { conflictingShortcutId, sequence, shortcutId },
				kind: 'conflict',
			};
		}
		const changed =
			!keyboardShortcutOverridesEqual(this.#snapshot.overrides, overrides, this.#platform) ||
			!keyboardShortcutScopedOverridesEqual(
				this.#snapshot.scopedOverrides,
				scopedOverrides,
				this.#platform,
			);
		if (!changed && this.#snapshot.persistenceIssue === null) return { kind: 'unchanged' };

		const revision = ++this.#revision;
		this.#snapshot = createSnapshot(
			resolution,
			overrides,
			scopedOverrides,
			this.#snapshot.persistenceIssue,
		);
		this.#persistence.write(() => {
			const saved =
				this.#scopedRules === undefined
					? writeKeyboardShortcutOverrides(this.#storage, overrides)
					: this.#scopedRules.writeSteps(this.#storage, overrides, scopedOverrides);
			if (this.#disposed || this.#revision !== revision) return;
			this.#snapshot = createSnapshot(
				resolution,
				overrides,
				scopedOverrides,
				saved ? null : 'write-failed',
			);
			this.#emit();
		});
		if (this.#disposed) return { kind: 'disposed' };
		return this.#snapshot.persistenceIssue === null && !this.#persistence.pending
			? { kind: 'applied-and-saved' }
			: { kind: 'applied-session-only' };
	}

	#emit(): void {
		const listeners = new Set(this.#listeners);
		for (const listener of listeners) {
			if (this.#disposed) break;
			try {
				listener();
			} catch {
				// A consumer cannot prevent the remaining stable subscribers from observing the update.
			}
		}
	}
}

export function keyboardShortcutBindingSource(
	snapshot: KeyboardShortcutSettingsSnapshot,
	shortcutId: KeyboardShortcutAnyId,
): 'custom' | 'default' {
	return snapshot.overrides.some((override) => override.shortcutId === shortcutId) ||
		snapshot.scopedOverrides.some((override) => override.shortcutId === shortcutId)
		? 'custom'
		: 'default';
}

function createSnapshot(
	{ bindings, scopedBindings, shadows, yields }: KeyboardShortcutResolution,
	overrides: readonly KeyboardShortcutOverride[],
	scopedOverrides: readonly KeyboardShortcutScopedOverride[],
	persistenceIssue: KeyboardShortcutPersistenceIssue | null,
): KeyboardShortcutSettingsSnapshot {
	return Object.freeze({
		bindings,
		overrides,
		persistenceIssue,
		scopedBindings,
		scopedOverrides,
		shadows,
		yields,
	});
}
