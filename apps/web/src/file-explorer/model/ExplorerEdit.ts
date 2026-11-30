import type { ExplorerNameMessage } from './explorer-name-validation';

/** What an inline edit of a name asks for. */
export interface ExplorerEditRequest {
	/** A folder's name, which the first selection and F2 take whole. */
	readonly directory: boolean;
	/** The folder the name is typed in, where the file icon reads it. */
	readonly folder: string;
	/** The key of the row whose name the input takes the place of. */
	readonly key: string;
	/**
	 * Hears the name once the edit ends: whether to apply it, and whether the keys go back to the
	 * tree, as they do unless focus left the Explorer or is in a field of its own.
	 */
	readonly onFinish: (value: string, apply: boolean, keepsKeys: boolean) => void;
	/** VS Code's message for a name; an error keeps it from applying. */
	readonly validate: (value: string) => ExplorerNameMessage | null;
	/** The name it starts with: empty for a new item. */
	readonly value: string;
}

/** What the input shows of the edit. */
export interface ExplorerEditView {
	readonly directory: boolean;
	readonly folder: string;
	/** Which edit it is, so a row that starts another one draws a new input for it. */
	readonly id: number;
	/** The key of the row it is in. */
	readonly key: string;
	readonly message: ExplorerNameMessage | null;
	readonly value: string;
}

/** VS Code's F2 in the input: the name before its last dot, all of it, then what follows the dot. */
type SelectionStep = 'all' | 'prefix' | 'suffix';

/** What VS Code's F2 selects next: the name before the last dot, then all of it, then the rest. */
const NEXT_STEP: Readonly<Record<SelectionStep, SelectionStep>> = {
	all: 'suffix',
	prefix: 'all',
	suffix: 'prefix',
};

interface InputSelection {
	readonly direction: 'backward' | 'forward' | 'none';
	readonly end: number;
	readonly start: number;
}

interface RunningEdit {
	/** Whether the input held the keys as it went, so the next one takes them. */
	focused: boolean;
	input: HTMLInputElement | null;
	readonly request: ExplorerEditRequest;
	selection: InputSelection;
	step: SelectionStep;
	view: ExplorerEditView;
}

function blocks(message: ExplorerNameMessage | null): boolean {
	return message !== null && message.kind !== 'whitespace';
}

function nextTask(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

/**
 * The Explorer's inline name edit, VS Code's InlineEditInputBox, kept apart from the input that
 * shows it: the tree draws its rows in slots, so the input goes whenever its row moves to another
 * slot, and the next input takes up the edit with its name, selection and focus. Enter applies a
 * name without an error and Escape cancels; focus leaving applies a name without an error and
 * cancels any other, while focus that leaves the window alone keeps the edit. An edit whose row
 * leaves sight is cancelled, as VS Code cancels one that scrolls out of view.
 */
export class ExplorerEdit {
	#current: RunningEdit | null = null;
	readonly #listeners = new Set<() => void>();
	#started = 0;

	/** The key of the row being edited; null while nothing is. */
	get key(): string | null {
		return this.#current?.request.key ?? null;
	}

	readonly getSnapshot = (): ExplorerEditView | null => this.#current?.view ?? null;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Starts an edit, cancelling one that runs. */
	start(request: ExplorerEditRequest): void {
		this.cancel();
		const { directory, folder, key, value } = request;
		const lastDot = value.lastIndexOf('.');
		this.#started += 1;
		this.#current = {
			focused: true,
			input: null,
			request,
			selection: {
				direction: 'none',
				end: lastDot > 0 && !directory ? lastDot : value.length,
				start: 0,
			},
			step: 'prefix',
			view: { directory, folder, id: this.#started, key, message: request.validate(value), value },
		};
		this.#notify();
	}

	setValue(value: string): void {
		const edit = this.#current;
		if (edit === null || edit.view.value === value) return;
		edit.view = { ...edit.view, message: edit.request.validate(value), value };
		this.#notify();
	}

	/** Enter: applies the name unless it has an error. */
	accept(): void {
		const edit = this.#current;
		if (edit !== null && !blocks(edit.view.message)) this.#finish(edit, true);
	}

	/** Escape, or anything else that calls the edit off. */
	cancel(): void {
		const edit = this.#current;
		if (edit !== null) this.#finish(edit, false);
	}

	/** VS Code's F2 in the input of a file whose name has a dot. */
	cycleSelection(input: HTMLInputElement): void {
		const edit = this.#current;
		const dot = input.value.lastIndexOf('.');
		if (edit === null || edit.view.directory || dot < 0) return;
		const step = NEXT_STEP[edit.step];
		edit.step = step;
		if (step === 'all') input.setSelectionRange(0, input.value.length);
		else if (step === 'suffix') input.setSelectionRange(dot + 1, input.value.length);
		else input.setSelectionRange(0, dot);
	}

	/**
	 * Lets an input show the edit: it takes the edit's selection, and the keys when the input before
	 * it held them. Returns what lets it go; an edit no input takes up again is cancelled.
	 */
	attach(input: HTMLInputElement): () => void {
		const edit = this.#current;
		if (edit === null) return () => undefined;
		edit.input = input;
		const { direction, end, start } = edit.selection;
		input.setSelectionRange(start, end, direction);
		if (edit.focused) input.focus({ preventScroll: true });
		const document = input.ownerDocument;
		const onBlur = (): void => {
			void this.#left(edit, input);
		};
		input.addEventListener('blur', onBlur);
		// VS Code cancels the edit once its row scrolls out of view.
		const frame = input.closest('[role="tree"]');
		let seen = false;
		const observer =
			frame === null
				? null
				: new IntersectionObserver(
						(entries) => {
							for (const entry of entries) {
								if (entry.isIntersecting) seen = true;
								else if (seen && this.#current === edit) this.#finish(edit, false);
							}
						},
						{ root: frame },
					);
		observer?.observe(input);
		return () => {
			observer?.disconnect();
			input.removeEventListener('blur', onBlur);
			if (edit.input !== input) return;
			edit.input = null;
			edit.focused = document.activeElement === input;
			edit.selection = {
				direction: input.selectionDirection ?? 'none',
				end: input.selectionEnd ?? input.value.length,
				start: input.selectionStart ?? 0,
			};
			void nextTask().then(() => {
				if (this.#current === edit && edit.input === null) this.#finish(edit, false);
			});
		};
	}

	/**
	 * VS Code's blur: once the focus has moved, the name applies unless it has an error, and the
	 * edit is cancelled otherwise. The input keeps the edit while it holds the keys of a window that
	 * lost focus, and an input that left the document with its row hands the edit to the next one.
	 */
	async #left(edit: RunningEdit, input: HTMLInputElement): Promise<void> {
		const document = input.ownerDocument;
		for (;;) {
			await nextTask();
			if (this.#current !== edit || edit.input !== input || !input.isConnected) return;
			if (document.activeElement !== input) break;
			if (document.hasFocus()) return;
			await new Promise<void>((resolve) => {
				document.defaultView?.addEventListener('focus', () => resolve(), { once: true });
			});
		}
		this.#finish(edit, !blocks(edit.view.message));
	}

	#finish(edit: RunningEdit, apply: boolean): void {
		if (this.#current !== edit) return;
		this.#current = null;
		const { input } = edit;
		const active = input?.ownerDocument.activeElement ?? null;
		const keepsKeys =
			input === null ||
			active === null ||
			active === input ||
			active === input.ownerDocument.body ||
			// A press of one of the Explorer's title Actions, which ends the edit as it takes the keys.
			(active.closest('[data-slot="file-explorer"]') !== null && !active.matches('input'));
		this.#notify();
		edit.request.onFinish(edit.view.value, apply, keepsKeys);
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
