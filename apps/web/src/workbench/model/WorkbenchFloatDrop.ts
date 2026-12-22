import type { WorkbenchDragGhost } from '../types/workbench-drag-ghost';

/** Whether the floating window's drop place shows, and whether a release now drops there. */
export interface WorkbenchFloatDropState {
	/** What the drag carries; null while none runs. */
	readonly ghost: WorkbenchDragGhost | null;
	readonly lit: boolean;
	readonly shown: boolean;
}

const HIDDEN: WorkbenchFloatDropState = Object.freeze({ ghost: null, lit: false, shown: false });

/**
 * The place where a drag of a whole Tab, a Panel or a whole Area in the layout drops into the
 * Workspace's floating window. It shows while such a drag runs, and lights up while a release would move what the drag
 * carries into that window: over the place itself, or anywhere with Alt held.
 */
export class WorkbenchFloatDrop {
	private state: WorkbenchFloatDropState = HIDDEN;
	private drags = 0;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): WorkbenchFloatDropState => this.state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** A drag of `ghost`, which the floating window can take, started; the returned function ends it. */
	public readonly begin = (ghost: WorkbenchDragGhost): (() => void) => {
		this.drags += 1;
		let ended = false;
		this.set({ ghost, lit: this.state.lit, shown: true });
		return () => {
			if (ended) return;
			ended = true;
			this.drags -= 1;
			if (this.drags === 0) this.set(HIDDEN);
		};
	};

	/** Whether a release now would move what the drag carries into the floating window. */
	public readonly light = (lit: boolean): void => {
		if (this.drags === 0 || this.state.lit === lit) return;
		this.set({ ...this.state, lit });
	};

	private set(state: WorkbenchFloatDropState): void {
		if (this.state === state) return;
		this.state = state;
		for (const listener of this.listeners) listener();
	}
}
