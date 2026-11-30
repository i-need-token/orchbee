import type {
	FileError,
	FileUndoElement,
	FileUndoOutcome,
	FileUndoStack,
	FileUndoStep,
} from '../../file-session';

/** How many changes a Workspace keeps to undo; the oldest go first past it. */
const KEPT_ELEMENTS = 1000;
const NONE: FileUndoOutcome = { kind: 'none' };
const DECLINED: FileUndoOutcome = { kind: 'declined' };

/**
 * One Workspace's undo stack for its files, as VS Code's undo service keeps a workspace element on
 * the stack of each resource it touched. Undo takes the source's newest change, asking first where
 * the change asks for it, and Redo the oldest change the source undid; a file's editor takes back
 * the newest change that touched the file, wholly or in part, as VS Code's editor takes the top of
 * that file's stack. Pushing a change drops the undone changes that touched any of its resources,
 * and a failed undo or redo drops every change that touched any of the failed one's, as VS Code
 * drops those resources' stacks. One undo or redo runs at a time; another asked meanwhile does
 * nothing.
 */
export class WorkbenchFileUndo implements FileUndoStack {
	readonly #aborted = new AbortController();
	#busy = false;
	/** Undone changes, the next to make again first. */
	#future: FileUndoElement[] = [];
	readonly #listeners = new Set<() => void>();
	/** Changes to undo, the newest last. */
	#past: FileUndoElement[] = [];

	canRedo(source: string): boolean {
		return !this.#busy && this.#future.some((element) => element.source === source);
	}

	canUndo(source: string): boolean {
		return !this.#busy && this.#past.some((element) => element.source === source);
	}

	newest(resource: string): FileUndoElement | null {
		for (let index = this.#past.length - 1; index >= 0; index -= 1) {
			const element = this.#past[index];
			if (element?.resources.includes(resource) === true) return element;
		}
		return null;
	}

	push(element: FileUndoElement): void {
		if (this.#aborted.signal.aborted) return;
		const touched = new Set(element.resources);
		this.#future = this.#future.filter((each) => !each.resources.some((key) => touched.has(key)));
		this.#past.push(element);
		if (this.#past.length > KEPT_ELEMENTS) this.#past.splice(0, this.#past.length - KEPT_ELEMENTS);
		this.#notify();
	}

	async redo(source: string): Promise<FileUndoOutcome> {
		const element = this.#future.find((each) => each.source === source);
		if (this.#busy || element === undefined) return NONE;
		return this.#run(
			element,
			() => element.redo(this.#aborted.signal),
			() => {
				this.#future = this.#future.filter((each) => each !== element);
				this.#past.push(element);
			},
		);
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	async undo(
		source: string,
		confirm: (label: string) => Promise<boolean>,
	): Promise<FileUndoOutcome> {
		const element = [...this.#past].reverse().find((each) => each.source === source);
		if (this.#busy || element === undefined) return NONE;
		return this.#run(
			element,
			async () => {
				if (element.confirmBeforeUndo && !(await confirm(element.label))) return 'declined';
				return element.undo(this.#aborted.signal);
			},
			() => {
				this.#past = this.#past.filter((each) => each !== element);
				this.#future.unshift(element);
			},
		);
	}

	async undoElement(
		element: FileUndoElement,
		step: (signal: AbortSignal) => Promise<FileUndoStep>,
	): Promise<FileUndoOutcome> {
		if (this.#busy || !this.#past.includes(element)) return NONE;
		let whole = false;
		return this.#run(
			element,
			async () => {
				const result = await step(this.#aborted.signal);
				if (result === 'part' || result === 'whole') {
					whole = result === 'whole';
					return null;
				}
				return result;
			},
			() => {
				// What is left of an element taken back in part stays where it was; one left with
				// nothing is gone, and one taken back whole waits to be made again.
				if (!whole && element.resources.length > 0) return;
				this.#past = this.#past.filter((each) => each !== element);
				if (whole) this.#future.unshift(element);
			},
		);
	}

	/** Calls off what runs and forgets every change, as the Workspace goes. */
	dispose(): void {
		this.#aborted.abort();
		this.#past = [];
		this.#future = [];
		this.#listeners.clear();
	}

	async #run(
		element: FileUndoElement,
		step: () => Promise<FileError | 'declined' | null>,
		done: () => void,
	): Promise<FileUndoOutcome> {
		this.#busy = true;
		this.#notify();
		try {
			const result = await step().catch((): FileError => ({ code: 'failed' }));
			if (this.#aborted.signal.aborted) return NONE;
			if (result === 'declined') return DECLINED;
			if (result === null) {
				done();
				return { kind: 'done', label: element.label };
			}
			const touched = new Set(element.resources);
			const kept = (each: FileUndoElement): boolean =>
				!each.resources.some((key) => touched.has(key));
			this.#past = this.#past.filter(kept);
			this.#future = this.#future.filter(kept);
			return { error: result, kind: 'failed', label: element.label };
		} finally {
			this.#busy = false;
			this.#notify();
		}
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
