import type { ProductIconName } from '@orchbee/ui/components';

import {
	movedQuickPickItem,
	type WorkbenchQuickPickMove,
	type WorkbenchQuickPickMoveMode,
} from './movedQuickPickItem';

/** The icon a pick's item shows before its label: VS Code's icon for a file, or one of its own. */
type WorkbenchQuickPickIcon =
	| { readonly kind: 'file'; readonly name: string; readonly path: string }
	| { readonly kind: 'product'; readonly name: ProductIconName };

/** A span of an item's label or description that matched, `[start, end)` in UTF-16 units. */
type WorkbenchQuickPickRange = readonly [start: number, end: number];

/** What of an item's label and description shows as matched, as VS Code's quick pick highlights. */
interface WorkbenchQuickPickHighlights {
	readonly description?: readonly WorkbenchQuickPickRange[] | undefined;
	readonly label?: readonly WorkbenchQuickPickRange[] | undefined;
}

/** A button at an item's end, as VS Code's Remove from Recently Opened; pressing it keeps the pick. */
interface WorkbenchQuickPickButton {
	/**
	 * The icon in `icon`'s place while the pointer is over the item, as VS Code's editor picker turns
	 * the dot of unsaved edits into a cross. The button then shows at all times.
	 */
	readonly hoverIcon?: ProductIconName | undefined;
	readonly icon: ProductIconName;
	readonly id: string;
	/** The button's accessible name and tooltip. */
	readonly label: string;
}

/** The buttons at a separator's end, and what a press of one hands over. */
interface WorkbenchQuickPickSeparatorActions<Value> {
	readonly buttons: readonly WorkbenchQuickPickButton[];
	/** Unique among the pick's items and separators. */
	readonly id: string;
	readonly value: Value;
}

/** A row of a pick session: an item to choose, or a separator with an optional label. */
type WorkbenchQuickPickEntry<Value> =
	| {
			/** What a screen reader reads in place of the label and the description. */
			readonly accessibleName?: string | undefined;
			readonly buttons?: readonly WorkbenchQuickPickButton[] | undefined;
			/**
			 * Choosing the item puts this text in the field, in place of accepting it, as VS Code's help
			 * goes on to a prefix.
			 */
			readonly completes?: string | undefined;
			readonly description?: string | undefined;
			readonly highlights?: WorkbenchQuickPickHighlights | undefined;
			readonly icon?: WorkbenchQuickPickIcon | undefined;
			readonly id: string;
			/** Shows the item in italics, as VS Code shows an editor in preview. */
			readonly italic?: boolean | undefined;
			/** The keys that do what choosing the item does, shown at its end. */
			readonly keys?: string | undefined;
			readonly kind: 'item';
			readonly label: string;
			readonly value: Value;
	  }
	| {
			readonly actions?: WorkbenchQuickPickSeparatorActions<Value> | undefined;
			readonly description?: string | undefined;
			readonly kind: 'separator';
			readonly label?: string | undefined;
	  };

/** The rows a requester finds for the field's text, in place of the built-in filter. */
interface WorkbenchQuickPickUpdate<Value> {
	/** Shown while more rows for the same text are still coming. */
	readonly busy?: boolean | undefined;
	/** What the list says while it holds no item, in place of the default. */
	readonly empty?: string | undefined;
	readonly entries: readonly WorkbenchQuickPickEntry<Value>[];
	/** The buttons at the field's end while these rows show; none without any. */
	readonly fieldButtons?: readonly WorkbenchQuickPickButton[] | undefined;
	/** The item active as these rows show, by its identity, or none with null; it overrides `keepActive`. */
	readonly activeId?: string | null | undefined;
	/**
	 * Whether the active item stays while it still shows. Without it, the text's first rows make
	 * their first item active and later ones keep the active item.
	 */
	readonly keepActive?: boolean | undefined;
	/** What the field is for while these rows show, in place of the request's placeholder. */
	readonly placeholder?: string | undefined;
	/** The part of the field's text to select, as with `text`. */
	readonly selection?: WorkbenchQuickPickSelection | undefined;
	/** New text for the field; the requester, which chose it, is not asked for its rows. */
	readonly text?: string | undefined;
	/** A message under the field about the text, or null for none. */
	readonly validation?: WorkbenchQuickInputValidation | null | undefined;
}

/** What of a pick's field a requester changes; what it leaves out stays. */
type WorkbenchQuickPickFieldChange = Pick<
	WorkbenchQuickPickUpdate<never>,
	'selection' | 'text' | 'validation'
>;

/** A part of the field's text, `[start, end)` in UTF-16 units, selected as VS Code's `valueSelection`. */
type WorkbenchQuickPickSelection = readonly [start: number, end: number];

/**
 * A requester's answer to Enter in its pick: settle it with a value, or keep it open, with new text in
 * the field, a part of the text selected, and a message under the field until the text next changes.
 */
export type WorkbenchQuickPickAcceptance<Value> =
	| { readonly kind: 'accepted'; readonly value: Value }
	| {
			readonly kind: 'kept';
			readonly selection?: WorkbenchQuickPickSelection | undefined;
			readonly text?: string | undefined;
			readonly validation?: WorkbenchQuickInputValidation | null | undefined;
	  };

/** Which item a pick makes active first: by its place, or the item with an identity. */
type WorkbenchQuickPickActivation = 'first' | 'last' | 'second' | { readonly id: string };

/** The modifier keys one chord holds, among the keys that run a quick navigate. */
export interface WorkbenchQuickNavigateKeys {
	readonly altKey: boolean;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
}

/** A key let go while a pick has the keys, and the modifier keys still held. */
interface WorkbenchQuickInputKeyUp {
	readonly altKey: boolean;
	readonly ctrlKey: boolean;
	/** The key let go, as `KeyboardEvent.key` names it. */
	readonly key: string;
	readonly metaKey: boolean;
}

/** What every session shows around its rows or its field. */
interface WorkbenchQuickInputFrame {
	/** Shown while the requester is still working, such as loading a later step's items. */
	readonly busy?: boolean | undefined;
	readonly placeholder?: string | undefined;
	readonly step?: { readonly current: number; readonly total: number } | undefined;
	readonly title?: string | undefined;
}

export interface WorkbenchQuickPickRequest<Value> extends WorkbenchQuickInputFrame {
	/**
	 * The item active first: the first, unless this names the second, the last or one by its
	 * identity. Without the item it names, as when a pick that starts on the second item has one,
	 * none is active.
	 */
	readonly activation?: WorkbenchQuickPickActivation | undefined;
	/** Shows a Cancel button at the field's end, which ends the session as Escape does. */
	readonly cancelButton?: boolean | undefined;
	readonly entries: readonly WorkbenchQuickPickEntry<Value>[];
	/** Shows no field, as VS Code's quick navigate does when held keys open a pick. */
	readonly hideInput?: boolean | undefined;
	/** Keeps the session open when focus leaves it, as a host key question does; Escape still ends it. */
	readonly ignoreFocusOut?: boolean | undefined;
	/**
	 * Finds the items once the pick shows, which is busy until they come; they then show in place of
	 * `entries`, filtered by what was typed meanwhile. The signal aborts as the session ends.
	 */
	readonly load?:
		| ((signal: AbortSignal) => Promise<readonly WorkbenchQuickPickEntry<Value>[]>)
		| undefined;
	/** Filters on the items' descriptions as well as their labels. */
	readonly matchOnDescription?: boolean | undefined;
	/** Shows an OK button at the field's end, which does what Enter does. */
	readonly okButton?: boolean | undefined;
	/**
	 * Takes Enter, and a click on an item, in place of accepting the item, as VS Code's quick pick
	 * hands its accept to the requester: with the item's value, or null while none is active, and the
	 * field's text. The pick shows that it is busy until the answer, and takes no other Enter meanwhile.
	 */
	readonly onAccept?:
		| ((
				active: Value | null,
				text: string,
				signal: AbortSignal,
		  ) => Promise<WorkbenchQuickPickAcceptance<Value>>)
		| undefined;
	/**
	 * VS Code's accept in the background, on Right with the cursor at the end of the field's text or a
	 * middle click on an item: hands over the item's value, and the pick stays open with the keys.
	 * Without it a pick takes neither.
	 */
	readonly onAcceptInBackground?: ((value: Value) => void) | undefined;
	/**
	 * Called as the keys make another item active, with its value, or null as none is. What it answers
	 * shows with the item, as VS Code's file dialog puts the item's name in its field.
	 */
	readonly onActive?: ((active: Value | null) => WorkbenchQuickPickFieldChange | null) | undefined;
	/** A press of an item's or a separator's button, with its value; the pick stays open. */
	readonly onButton?: ((value: Value, buttonId: string) => void) | undefined;
	/** A press of a button at the field's end; the pick stays open. */
	readonly onFieldButton?: ((buttonId: string) => void) | undefined;
	/**
	 * Finds the rows for each text the field holds, in place of the built-in filter: called with the
	 * empty text as the pick opens and again with each change, and its signal aborts at the next
	 * change or as the session ends. Each `show` before then replaces the rows. The first one for a
	 * text makes its first item active, `activation` naming it for the empty text; later ones keep
	 * the active item while it still shows, unless an update says otherwise.
	 */
	readonly provide?:
		| ((
				filter: string,
				show: (update: WorkbenchQuickPickUpdate<Value>) => void,
				signal: AbortSignal,
		  ) => void)
		| undefined;
	/**
	 * VS Code's quick navigate: the chords that opened the pick. Letting go of a modifier key one of
	 * them holds accepts the active item, once.
	 */
	readonly quickNavigate?: readonly WorkbenchQuickNavigateKeys[] | undefined;
	/** Ends the session as cancelled once it aborts, as when the requester no longer needs a pick. */
	readonly signal?: AbortSignal | undefined;
	/** The text the field starts with, which the first rows are found or filtered for. */
	readonly value?: string | undefined;
	/** The part of that text selected as the pick opens. */
	readonly valueSelection?: WorkbenchQuickPickSelection | undefined;
}

/** A pick of several items, each with a check, as VS Code's `canSelectMany`. */
export interface WorkbenchQuickPickManyRequest<Value> extends WorkbenchQuickInputFrame {
	/**
	 * What stays checked once the check of one item changed, as items that exclude each other need;
	 * absent, what is checked now.
	 */
	readonly change?: ((checked: readonly string[], itemId: string) => readonly string[]) | undefined;
	/** The items checked first, by their identities. */
	readonly checked: readonly string[];
	/**
	 * Finds the items once the pick shows, which is busy until they come. A failure ends the pick as
	 * cancelled, and the signal aborts as the session ends.
	 */
	readonly load: (signal: AbortSignal) => Promise<readonly WorkbenchQuickPickEntry<Value>[]>;
	/** Ends the session as cancelled once it aborts, as when the requester no longer needs a pick. */
	readonly signal?: AbortSignal | undefined;
}

interface WorkbenchQuickInputValidation {
	readonly message: string;
	readonly severity: 'error' | 'info' | 'warning';
}

export interface WorkbenchQuickInputRequest extends WorkbenchQuickInputFrame {
	/** Keeps the session open when focus leaves it, as a credential prompt does; Escape still ends it. */
	readonly ignoreFocusOut?: boolean | undefined;
	readonly password?: boolean | undefined;
	readonly prompt?: string | undefined;
	/** Ends the session as cancelled once it aborts, as when what it asks for is no longer awaited. */
	readonly signal?: AbortSignal | undefined;
	/**
	 * Checks one value. The signal aborts once the value changes or the session ends, and only the
	 * current value's answer is shown; an answer of `error` severity, or none yet, keeps Enter from
	 * accepting. A rejected check counts as no message.
	 */
	readonly validate?:
		| ((value: string, signal: AbortSignal) => Promise<WorkbenchQuickInputValidation | null>)
		| undefined;
	readonly value?: string | undefined;
	/** The part of that value selected as the input opens, in place of all of it. */
	readonly valueSelection?: WorkbenchQuickPickSelection | undefined;
}

export type WorkbenchQuickInputOutcome<Value> =
	| { readonly kind: 'accepted'; readonly value: Value }
	| { readonly kind: 'cancelled' };

/** A row of a pick as the surface renders it, without the requester's value. */
export type WorkbenchQuickPickRow =
	| {
			readonly accessibleName?: string | undefined;
			readonly buttons: readonly WorkbenchQuickPickButton[];
			readonly completes?: string | undefined;
			readonly description?: string | undefined;
			readonly highlights: WorkbenchQuickPickHighlights;
			readonly icon?: WorkbenchQuickPickIcon | undefined;
			readonly id: string;
			readonly italic: boolean;
			readonly keys?: string | undefined;
			readonly kind: 'item';
			readonly label: string;
	  }
	| {
			readonly buttons: readonly WorkbenchQuickPickButton[];
			readonly description?: string | undefined;
			/** What a press of one of its buttons names it by; null for a separator without any. */
			readonly id: string | null;
			readonly kind: 'separator';
			readonly label?: string | undefined;
	  };

/** The current session as the surface renders it, without the requester's values. */
export type WorkbenchQuickInputSession =
	| {
			/** The shown item that Enter accepts, or null while none is active. */
			readonly activeId: string | null;
			/** Whether a Cancel button ends the field. */
			readonly cancelButton: boolean;
			/** The items a pick of several has checked, which Enter accepts; null for a pick of one. */
			readonly checked: readonly string[] | null;
			/** What the list says while it holds no item; undefined for the default. */
			readonly empty: string | undefined;
			/** The buttons at the field's end. */
			readonly fieldButtons: readonly WorkbenchQuickPickButton[];
			/** What the field holds, which the rows match. */
			readonly filter: string;
			/**
			 * Whether the item under a moving pointer becomes active. A pick whose active item puts text
			 * in its field, as Save As's picker does, keeps its active item where the keys put it, so
			 * that the pointer passing over it never changes what was typed.
			 */
			readonly followsPointer: boolean;
			readonly frame: WorkbenchQuickInputFrame;
			readonly id: number;
			readonly ignoreFocusOut: boolean;
			readonly inputHidden: boolean;
			readonly kind: 'pick';
			/** Whether an OK button, which accepts as Enter does, ends the field. */
			readonly okButton: boolean;
			/** The rows the filter keeps. */
			readonly rows: readonly WorkbenchQuickPickRow[];
			/** The part of the field's text to select, each time a new one is given. */
			readonly selection: WorkbenchQuickPickSelection | null;
			/** The message under the field that the requester's answer to Enter gave. */
			readonly validation: WorkbenchQuickInputValidation | null;
	  }
	| {
			readonly frame: WorkbenchQuickInputFrame;
			readonly id: number;
			readonly ignoreFocusOut: boolean;
			readonly kind: 'input';
			readonly password: boolean;
			readonly prompt: string | undefined;
			/** The part of the value selected as the input opens; null for all of it. */
			readonly selection: WorkbenchQuickPickSelection | null;
			readonly validating: boolean;
			readonly validation: WorkbenchQuickInputValidation | null;
			readonly value: string;
	  };

type PickSnapshot = Extract<WorkbenchQuickInputSession, { readonly kind: 'pick' }>;
type InputSnapshot = Extract<WorkbenchQuickInputSession, { readonly kind: 'input' }>;

/** A pick whose requester finds its rows. */
interface PickProvider {
	/** Aborts as the text changes or the session ends. */
	controller: AbortController;
	/** Asks for the rows of one text; their updates show until the signal aborts. */
	readonly provide: (filter: string, signal: AbortSignal, first: boolean) => void;
}

/** The checks of a pick of several items. */
interface PickMany {
	/** What is checked once the check of an item changed. */
	readonly change: (checked: readonly string[], itemId: string) => readonly string[];
	/** Settles the pick with what is checked. */
	readonly settle: (checked: readonly string[]) => void;
}

type ActiveSession =
	| {
			/** The requester's answer to Enter that is still to come. */
			accepting: AbortController | null;
			/** Asks what the requester changes of the field for the item the keys make active. */
			readonly activated: (itemId: string | null) => WorkbenchQuickPickFieldChange | null;
			/** Asks the requester's answer to Enter on an item, or on none; null without one. */
			answer: ((itemId: string | null) => void) | null;
			/** Hands an item to a requester that takes one in the background; null for any other. */
			readonly background: ((itemId: string) => void) | null;
			/** Every row the requester gave, before the filter. */
			entries: readonly WorkbenchQuickPickRow[];
			/** What the request shows around the rows. */
			readonly frame: WorkbenchQuickInputFrame;
			readonly kind: 'pick';
			/** The items the requester is still finding; null once they came, or without any to find. */
			loading: AbortController | null;
			/** The checks of a pick of several items; null for a pick of one. */
			readonly many: PickMany | null;
			readonly matchOnDescription: boolean;
			/** What the requester's latest rows say the field is for; undefined for the request's. */
			placeholder: string | undefined;
			/** Runs a press of an item's or a separator's button. */
			readonly press: (rowId: string, buttonId: string) => void;
			/** Runs a press of a button at the field's end. */
			readonly pressField: (buttonId: string) => void;
			provider: PickProvider | null;
			/** The requester's latest rows say more are coming. */
			providerBusy: boolean;
			/** The chords whose modifier keys accept once let go, until one is. */
			quickNavigate: readonly WorkbenchQuickNavigateKeys[];
			readonly settle: (itemId: string | null) => void;
			snapshot: PickSnapshot;
	  }
	| {
			controller: AbortController | null;
			readonly kind: 'input';
			readonly settle: (value: string | null) => void;
			snapshot: InputSnapshot;
			readonly validate: WorkbenchQuickInputRequest['validate'];
	  };

type PickSession = Extract<ActiveSession, { readonly kind: 'pick' }>;

const CANCELLED = Object.freeze({ kind: 'cancelled' as const });

/** The part of a pick's snapshot that a requester's change of its field replaces. */
function changedField({
	selection,
	text,
	validation,
}: WorkbenchQuickPickFieldChange): Partial<PickSnapshot> {
	return {
		...(selection === undefined ? {} : { selection }),
		...(text === undefined ? {} : { filter: text }),
		...(validation === undefined ? {} : { validation }),
	};
}

/** What a pick shows around its rows: busy while rows are coming or an answer to Enter is. */
function pickFrame(active: PickSession): WorkbenchQuickInputFrame {
	const { frame } = active;
	return {
		busy:
			active.providerBusy ||
			active.accepting !== null ||
			active.loading !== null ||
			frame.busy === true,
		placeholder: active.placeholder ?? frame.placeholder,
		step: frame.step,
		title: frame.title,
	};
}

/**
 * The quick input's request-driven sessions. One session is current at a time: a new request
 * cancels the current one, and every request settles exactly once, as accepted or cancelled. Events
 * name the session they came from, so one that arrives after its session ended does nothing.
 */
export class WorkbenchQuickInputSessions {
	#active: ActiveSession | null = null;
	readonly #listeners = new Set<() => void>();
	#nextId = 1;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly getSnapshot = (): WorkbenchQuickInputSession | null => this.#active?.snapshot ?? null;

	pick<Value>(
		request: WorkbenchQuickPickRequest<Value>,
	): Promise<WorkbenchQuickInputOutcome<Value>> {
		const { signal } = request;
		if (signal?.aborted === true) return Promise.resolve(CANCELLED);
		return new Promise((resolve) => {
			const id = this.#replace();
			const onAbort = (): void => this.cancel(id);
			signal?.addEventListener('abort', onAbort, { once: true });
			const finish = (outcome: WorkbenchQuickInputOutcome<Value>): void => {
				signal?.removeEventListener('abort', onAbort);
				resolve(outcome);
			};
			// The entries shown now, whose values an accept or a button press reads.
			let shown = request.entries;
			const entryOf = (itemId: string | null) =>
				shown.find((candidate) => candidate.kind === 'item' && candidate.id === itemId);
			const pressed = (rowId: string): { readonly value: Value } | undefined => {
				for (const entry of shown) {
					const row = entry.kind === 'item' ? entry : entry.actions;
					if (row?.id === rowId) return row;
				}
				return undefined;
			};
			const activation = request.activation ?? 'first';
			const entries = Object.freeze(request.entries.map(pickRow));
			const filter = request.value ?? '';
			const matchOnDescription = request.matchOnDescription === true;
			const { load, onAccept, onAcceptInBackground, onActive, provide } = request;
			const rows =
				provide === undefined && filter !== ''
					? shownRows(entries, filter, matchOnDescription)
					: entries;
			const active: PickSession = {
				accepting: null,
				activated: (itemId) => {
					const entry = entryOf(itemId);
					return onActive?.(entry?.kind === 'item' ? entry.value : null) ?? null;
				},
				answer: null,
				background:
					onAcceptInBackground === undefined
						? null
						: (itemId) => {
								const entry = entryOf(itemId);
								if (entry?.kind === 'item') onAcceptInBackground(entry.value);
							},
				entries,
				frame: request,
				kind: 'pick',
				loading: load === undefined ? null : new AbortController(),
				many: null,
				matchOnDescription,
				placeholder: undefined,
				press: (rowId, buttonId) => {
					const row = pressed(rowId);
					if (row !== undefined) request.onButton?.(row.value, buttonId);
				},
				pressField: (buttonId) => request.onFieldButton?.(buttonId),
				provider: null,
				providerBusy: false,
				quickNavigate: request.quickNavigate ?? [],
				settle: (itemId) => {
					const entry = entryOf(itemId);
					finish(entry?.kind === 'item' ? { kind: 'accepted', value: entry.value } : CANCELLED);
				},
				snapshot: Object.freeze({
					activeId: activeItemId(rows, filter === '' ? activation : 'first', null),
					cancelButton: request.cancelButton === true,
					checked: null,
					empty: undefined,
					fieldButtons: NO_BUTTONS,
					filter,
					followsPointer: onActive === undefined,
					frame: load === undefined ? request : { ...request, busy: true },
					id,
					ignoreFocusOut: request.ignoreFocusOut === true,
					inputHidden: request.hideInput === true,
					kind: 'pick',
					okButton: request.okButton === true,
					rows,
					selection: request.valueSelection ?? null,
					validation: null,
				}),
			};
			if (onAccept !== undefined) {
				active.answer = (itemId) => {
					if (active.accepting !== null) return;
					const accepting = new AbortController();
					active.accepting = accepting;
					const entry = entryOf(itemId);
					const text = active.snapshot.filter;
					this.#showPickFrame(active);
					const answered = (answer: WorkbenchQuickPickAcceptance<Value> | null): void => {
						if (this.#active !== active || active.accepting !== accepting) return;
						active.accepting = null;
						if (answer?.kind === 'accepted') {
							this.#teardown(active);
							finish({ kind: 'accepted', value: answer.value });
							this.#emit();
							return;
						}
						active.snapshot = Object.freeze({
							...active.snapshot,
							...(answer?.selection === undefined ? {} : { selection: answer.selection }),
							validation: answer?.validation ?? null,
						});
						if (answer?.text === undefined || answer.text === active.snapshot.filter) {
							this.#showPickFrame(active);
							return;
						}
						this.#showPickFrame(active, false);
						this.#filterPick(active, answer.text, active.snapshot.validation);
					};
					void onAccept(entry?.kind === 'item' ? entry.value : null, text, accepting.signal).then(
						answered,
						() => answered(null),
					);
				};
			}
			if (provide !== undefined) {
				active.provider = {
					controller: new AbortController(),
					provide: (text, providing, first) => {
						let fresh = true;
						provide(
							text,
							(update) => {
								if (providing.aborted || this.#active !== active) return;
								shown = update.entries;
								const updated = Object.freeze(update.entries.map(pickRow));
								const keep = update.keepActive ?? !fresh;
								const kept = keep ? active.snapshot.activeId : null;
								const named = update.activeId;
								let activeId: string | null = null;
								if (named === undefined) {
									activeId = activeItemId(updated, first && !keep ? activation : 'first', kept);
								} else if (named !== null) {
									activeId = activeItemId(updated, { id: named }, null);
								}
								active.placeholder = update.placeholder;
								active.providerBusy = update.busy === true;
								active.snapshot = Object.freeze({
									...active.snapshot,
									activeId,
									empty: update.empty,
									fieldButtons: update.fieldButtons ?? NO_BUTTONS,
									frame: pickFrame(active),
									rows: updated,
									...changedField(update),
								});
								fresh = false;
								this.#emit();
							},
							providing,
						);
					},
				};
			}
			this.#active = active;
			this.#emit();
			if (active.provider !== null) {
				active.provider.provide(filter, active.provider.controller.signal, true);
			}
			if (load !== undefined && active.loading !== null) {
				const loaded = (found: readonly WorkbenchQuickPickEntry<Value>[]): void => {
					if (this.#active !== active) return;
					active.loading = null;
					shown = found;
					active.entries = Object.freeze(found.map(pickRow));
					const text = active.snapshot.filter;
					const kept = shownRows(active.entries, text, matchOnDescription);
					active.snapshot = Object.freeze({
						...active.snapshot,
						activeId: activeItemId(kept, text === '' ? activation : 'first', null),
						frame: pickFrame(active),
						rows: kept,
					});
					this.#emit();
				};
				void load(active.loading.signal).then(loaded, () => loaded([]));
			}
		});
	}

	/**
	 * Picks several items, whose checks a click, or Space on the active one, changes, and Enter
	 * accepts. None is active until the keys move into the list.
	 */
	pickMany<Value>(
		request: WorkbenchQuickPickManyRequest<Value>,
	): Promise<WorkbenchQuickInputOutcome<readonly Value[]>> {
		const { load, signal } = request;
		if (signal?.aborted === true) return Promise.resolve(CANCELLED);
		return new Promise((resolve) => {
			const id = this.#replace();
			const onAbort = (): void => this.cancel(id);
			signal?.addEventListener('abort', onAbort, { once: true });
			const finish = (outcome: WorkbenchQuickInputOutcome<readonly Value[]>): void => {
				signal?.removeEventListener('abort', onAbort);
				resolve(outcome);
			};
			const loading = new AbortController();
			let entries: readonly WorkbenchQuickPickEntry<Value>[] = [];
			const active: PickSession = {
				accepting: null,
				activated: () => null,
				answer: null,
				background: null,
				entries: [],
				frame: request,
				kind: 'pick',
				loading,
				many: {
					change: request.change ?? ((checked) => checked),
					settle: (checked) =>
						finish({
							kind: 'accepted',
							value: entries.flatMap((entry) =>
								entry.kind === 'item' && checked.includes(entry.id) ? [entry.value] : [],
							),
						}),
				},
				matchOnDescription: false,
				placeholder: undefined,
				press: () => undefined,
				pressField: () => undefined,
				provider: null,
				providerBusy: false,
				quickNavigate: [],
				settle: () => finish(CANCELLED),
				snapshot: Object.freeze({
					activeId: null,
					cancelButton: false,
					checked: request.checked,
					empty: undefined,
					fieldButtons: NO_BUTTONS,
					filter: '',
					followsPointer: true,
					frame: { ...request, busy: true },
					id,
					ignoreFocusOut: false,
					inputHidden: false,
					kind: 'pick',
					okButton: true,
					rows: [],
					selection: null,
					validation: null,
				}),
			};
			this.#active = active;
			this.#emit();
			const loaded = (found: readonly WorkbenchQuickPickEntry<Value>[]): void => {
				if (this.#active !== active) return;
				active.loading = null;
				entries = found;
				active.entries = Object.freeze(found.map(pickRow));
				active.snapshot = Object.freeze({
					...active.snapshot,
					frame: pickFrame(active),
					rows: shownRows(active.entries, active.snapshot.filter, false),
				});
				this.#emit();
			};
			void load(loading.signal).then(loaded, () => this.cancel(id));
		});
	}

	input(request: WorkbenchQuickInputRequest): Promise<WorkbenchQuickInputOutcome<string>> {
		const { signal } = request;
		if (signal?.aborted === true) return Promise.resolve(CANCELLED);
		return new Promise((resolve) => {
			const id = this.#replace();
			const onAbort = (): void => this.cancel(id);
			signal?.addEventListener('abort', onAbort, { once: true });
			const active: Extract<ActiveSession, { readonly kind: 'input' }> = {
				controller: null,
				kind: 'input',
				settle: (value) => {
					signal?.removeEventListener('abort', onAbort);
					resolve(value === null ? CANCELLED : { kind: 'accepted', value });
				},
				snapshot: Object.freeze({
					frame: request,
					id,
					ignoreFocusOut: request.ignoreFocusOut === true,
					kind: 'input',
					password: request.password === true,
					prompt: request.prompt,
					selection: request.valueSelection ?? null,
					validating: false,
					validation: null,
					value: request.value ?? '',
				}),
				validate: request.validate,
			};
			this.#active = active;
			this.#check(active);
			this.#emit();
		});
	}

	/** Escape, a blur the session does not survive, or the window going away. */
	cancel(sessionId: number): void {
		const active = this.#current(sessionId);
		if (active !== null) this.#end(active, null);
	}

	/**
	 * Accepts a pick's item, the active one unless named, what a pick of several has checked, or an
	 * input's value its check allows.
	 */
	accept(sessionId: number, itemId?: string): boolean {
		const active = this.#current(sessionId);
		if (active === null) return false;
		if (active.kind === 'pick' && active.many !== null) {
			if (active.loading !== null) return false;
			this.#teardown(active);
			active.many.settle(active.snapshot.checked ?? []);
			this.#emit();
			return true;
		}
		if (active.kind === 'pick') {
			const chosen = itemId ?? active.snapshot.activeId;
			const row = active.snapshot.rows.find((each) => each.kind === 'item' && each.id === chosen);
			if (row?.kind === 'item' && row.completes !== undefined) {
				this.changeFilter(sessionId, row.completes);
				return true;
			}
			if (active.answer !== null) {
				active.answer(row === undefined ? null : chosen);
				return true;
			}
			if (chosen === null || row === undefined) return false;
			this.#end(active, chosen);
			return true;
		}
		const { validating, validation, value } = active.snapshot;
		if (validating || validation?.severity === 'error') return false;
		this.#end(active, value);
		return true;
	}

	/**
	 * Checks or unchecks an item of a pick of several, the active one unless named, which then is
	 * active. Answers whether the pick took it.
	 */
	toggle(sessionId: number, itemId?: string): boolean {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick' || active.many === null) return false;
		const { activeId, checked: before, rows } = active.snapshot;
		const chosen = itemId ?? activeId;
		if (chosen === null || !rows.some((row) => row.kind === 'item' && row.id === chosen)) {
			return false;
		}
		const others = (before ?? []).filter((each) => each !== chosen);
		const toggled = others.length === before?.length ? [...others, chosen] : others;
		const checked = Object.freeze([...active.many.change(toggled, chosen)]);
		active.snapshot = Object.freeze({ ...active.snapshot, activeId: chosen, checked });
		this.#emit();
		return true;
	}

	/**
	 * Hands a pick's item, the active one unless named, to a requester that takes one in the
	 * background, and keeps the pick open. Answers whether the pick took it.
	 */
	acceptInBackground(sessionId: number, itemId?: string): boolean {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick' || active.background === null) return false;
		const chosen = itemId ?? active.snapshot.activeId;
		const row = active.snapshot.rows.find((each) => each.kind === 'item' && each.id === chosen);
		if (chosen === null || row?.kind !== 'item' || row.completes !== undefined) return false;
		active.background(chosen);
		return true;
	}

	/**
	 * Filters a pick's rows by what its field holds; the first item kept becomes active. A pick whose
	 * requester finds its rows asks it for this text's, keeping the rows shown until they come.
	 */
	changeFilter(sessionId: number, filter: string): void {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick' || active.snapshot.filter === filter) return;
		// Typing on gives up the answer to an Enter still to come, and the message the last one left.
		if (active.accepting !== null) {
			active.accepting.abort();
			active.accepting = null;
			this.#showPickFrame(active, false);
		}
		this.#filterPick(active, filter, null);
	}

	/** Puts text in the current pick's field, all of it selected. Answers whether a pick was open. */
	fill(text: string): boolean {
		const active = this.#active;
		if (active?.kind !== 'pick') return false;
		const selection: WorkbenchQuickPickSelection = [0, text.length];
		active.snapshot = Object.freeze({ ...active.snapshot, selection });
		this.changeFilter(active.snapshot.id, text);
		return true;
	}

	/** A press of a shown row's button, which its requester runs; the pick stays open. */
	pressButton(sessionId: number, rowId: string, buttonId: string): void {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick') return;
		const row = active.snapshot.rows.find((each) => each.id === rowId);
		if (row?.buttons.some((button) => button.id === buttonId) === true) {
			active.press(rowId, buttonId);
		}
	}

	/** A press of a button at a pick's field's end, which its requester runs; the pick stays open. */
	pressFieldButton(sessionId: number, buttonId: string): void {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick') return;
		if (active.snapshot.fieldButtons.some((button) => button.id === buttonId)) {
			active.pressField(buttonId);
		}
	}

	/**
	 * Moves a pick's active item among its shown ones, and answers which is active now. A move stops
	 * at either end, unless held keys quick navigate, whose moves cycle.
	 */
	moveActive(sessionId: number, move: WorkbenchQuickPickMove): string | null {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick') return null;
		const navigating = active.quickNavigate.length > 0;
		return this.#move(active, move, { cycles: navigating, navigating });
	}

	/** Makes a shown item of a pick active. */
	activate(sessionId: number, itemId: string): void {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick') return;
		if (active.snapshot.rows.some((row) => row.kind === 'item' && row.id === itemId)) {
			this.#activate(active, itemId);
		}
	}

	/**
	 * VS Code's Quick Open navigate: moves the current pick's active item round its shown ones, and
	 * arms quick navigate with the chords that ran it. Answers whether a pick was open.
	 */
	navigate(
		direction: 'next' | 'previous',
		quickNavigate: readonly WorkbenchQuickNavigateKeys[],
	): boolean {
		const active = this.#active;
		if (active?.kind !== 'pick') return false;
		active.quickNavigate = quickNavigate;
		this.#move(active, direction, { cycles: true, navigating: quickNavigate.length > 0 });
		return true;
	}

	/**
	 * A key let go in a pick. While quick navigate is armed, letting go of a modifier key one of its
	 * chords holds ends it and accepts the active item, if any. Shift counts only once no other
	 * modifier key is held, so that a held Control goes on moving back with Shift.
	 */
	keyUp(sessionId: number, release: WorkbenchQuickInputKeyUp): void {
		const active = this.#current(sessionId);
		if (active?.kind !== 'pick') return;
		const othersHeld = release.altKey || release.ctrlKey || release.metaKey;
		const trigger = active.quickNavigate.some((keys) => {
			switch (release.key) {
				case 'Alt':
					return keys.altKey;
				case 'Control':
					return keys.ctrlKey;
				case 'Meta':
					return keys.metaKey;
				case 'Shift':
					return keys.shiftKey && !othersHeld;
				default:
					return false;
			}
		});
		if (!trigger) return;
		active.quickNavigate = [];
		this.accept(sessionId);
	}

	changeValue(sessionId: number, value: string): void {
		const active = this.#current(sessionId);
		if (active?.kind !== 'input' || active.snapshot.value === value) return;
		active.snapshot = Object.freeze({ ...active.snapshot, value });
		this.#check(active);
		this.#emit();
	}

	/** Cancels the current session, as when the Workbench unmounts; later requests still open. */
	close(): void {
		if (this.#active !== null) this.#end(this.#active, null);
	}

	#current(sessionId: number): ActiveSession | null {
		return this.#active?.snapshot.id === sessionId ? this.#active : null;
	}

	#replace(): number {
		if (this.#active !== null) this.#end(this.#active, null);
		const id = this.#nextId;
		this.#nextId += 1;
		return id;
	}

	#move(
		active: PickSession,
		move: WorkbenchQuickPickMove,
		mode: WorkbenchQuickPickMoveMode,
	): string | null {
		const { activeId, rows } = active.snapshot;
		const moved = movedQuickPickItem(rows, activeId, move, mode);
		this.#activate(active, moved);
		return moved;
	}

	#activate(active: PickSession, activeId: string | null): void {
		if (activeId === active.snapshot.activeId) return;
		const change = active.activated(activeId) ?? {};
		active.snapshot = Object.freeze({ ...active.snapshot, activeId, ...changedField(change) });
		this.#emit();
	}

	#end(active: ActiveSession, answer: string | null): void {
		this.#teardown(active);
		active.settle(answer);
		this.#emit();
	}

	/** Stops what the session still waits for; it is no longer current. */
	#teardown(active: ActiveSession): void {
		if (active.kind === 'input') {
			active.controller?.abort();
		} else {
			active.provider?.controller.abort();
			active.loading?.abort();
			active.accepting?.abort();
			active.accepting = null;
		}
		this.#active = null;
	}

	#showPickFrame(active: PickSession, emit = true): void {
		active.snapshot = Object.freeze({ ...active.snapshot, frame: pickFrame(active) });
		if (emit) this.#emit();
	}

	/**
	 * Gives a pick's field new text, with a message under it: a requester that finds the rows is
	 * asked for this text's, which replace the rows shown once they come; otherwise the filter keeps
	 * the rows that match and the first one becomes active.
	 */
	#filterPick(
		active: PickSession,
		filter: string,
		validation: WorkbenchQuickInputValidation | null,
	): void {
		const { provider } = active;
		if (provider !== null) {
			provider.controller.abort();
			provider.controller = new AbortController();
			active.snapshot = Object.freeze({ ...active.snapshot, filter, validation });
			this.#emit();
			provider.provide(filter, provider.controller.signal, false);
			return;
		}
		const rows = shownRows(active.entries, filter, active.matchOnDescription);
		const first = active.many === null ? rows.find((row) => row.kind === 'item') : undefined;
		active.snapshot = Object.freeze({
			...active.snapshot,
			activeId: first?.kind === 'item' ? first.id : null,
			filter,
			rows,
			validation,
		});
		this.#emit();
	}

	#check(active: Extract<ActiveSession, { readonly kind: 'input' }>): void {
		active.controller?.abort();
		active.controller = null;
		if (active.validate === undefined) return;
		const controller = new AbortController();
		active.controller = controller;
		active.snapshot = Object.freeze({ ...active.snapshot, validating: true });
		const settle = (validation: WorkbenchQuickInputValidation | null): void => {
			if (this.#active !== active || active.controller !== controller) return;
			active.controller = null;
			active.snapshot = Object.freeze({ ...active.snapshot, validating: false, validation });
			this.#emit();
		};
		active.validate(active.snapshot.value, controller.signal).then(settle, () => settle(null));
	}

	#emit(): void {
		for (const listener of this.#listeners) listener();
	}
}

/**
 * The item a pick's rows make active: the one already active while it still shows, else the one the
 * activation names, if any.
 */
function activeItemId(
	rows: readonly WorkbenchQuickPickRow[],
	activation: WorkbenchQuickPickActivation,
	kept: string | null,
): string | null {
	const items = rows.flatMap((row) => (row.kind === 'item' ? [row.id] : []));
	if (kept !== null && items.includes(kept)) return kept;
	if (typeof activation === 'object') return items.includes(activation.id) ? activation.id : null;
	switch (activation) {
		case 'first':
			return items[0] ?? null;
		case 'second':
			return items[1] ?? null;
		case 'last':
			return items.at(-1) ?? null;
	}
}

/**
 * The rows a filter keeps: items whose label, or description when the pick matches on it, holds the
 * text typed, and separators only while nothing is typed.
 */
function shownRows(
	rows: readonly WorkbenchQuickPickRow[],
	filter: string,
	matchOnDescription: boolean,
): readonly WorkbenchQuickPickRow[] {
	const needle = filter.trim().toLocaleLowerCase();
	if (needle === '') return rows;
	const matches = (text: string | undefined): boolean =>
		text !== undefined && text.toLocaleLowerCase().includes(needle);
	return Object.freeze(
		rows.filter(
			(row) =>
				row.kind === 'item' &&
				(matches(row.label) || (matchOnDescription && matches(row.description))),
		),
	);
}

const NO_BUTTONS: readonly WorkbenchQuickPickButton[] = Object.freeze([]);
const NO_HIGHLIGHTS: WorkbenchQuickPickHighlights = Object.freeze({});

function pickRow<Value>(entry: WorkbenchQuickPickEntry<Value>): WorkbenchQuickPickRow {
	return entry.kind === 'separator'
		? Object.freeze({
				buttons: entry.actions?.buttons ?? NO_BUTTONS,
				description: entry.description,
				id: entry.actions?.id ?? null,
				kind: 'separator',
				label: entry.label,
			})
		: Object.freeze({
				accessibleName: entry.accessibleName,
				buttons: entry.buttons ?? NO_BUTTONS,
				completes: entry.completes,
				description: entry.description,
				highlights: entry.highlights ?? NO_HIGHLIGHTS,
				icon: entry.icon,
				id: entry.id,
				italic: entry.italic === true,
				keys: entry.keys,
				kind: 'item',
				label: entry.label,
			});
}
