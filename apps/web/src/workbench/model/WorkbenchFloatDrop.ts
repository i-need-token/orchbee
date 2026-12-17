/** Whether the floating window's drop place shows, and whether a release now drops there. */
export interface WorkbenchFloatDropState {
	readonly lit: boolean;
	readonly shown: boolean;
}

const HIDDEN: WorkbenchFloatDropState = Object.freeze({ lit: false, shown: false });
const SHOWN: WorkbenchFloatDropState = Object.freeze({ lit: false, shown: true });
const LIT: WorkbenchFloatDropState = Object.freeze({ lit: true, shown: true });

/**
 * The place where a drag of a whole Tab or a Panel in the layout drops into the Workspace's floating
 * window. It shows while such a drag runs, and lights up while a release would move what the drag
 * carries into that window: over the place itself, or anywhere with Alt held.
 */
export class WorkbenchFloatDrop {
	private state = HIDDEN;
	private drags = 0;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): WorkbenchFloatDropState => this.state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** A drag of what the floating window can take started; the returned function ends it. */
	public readonly begin = (): (() => void) => {
		this.drags += 1;
		let ended = false;
		this.set(this.state.lit ? LIT : SHOWN);
		return () => {
			if (ended) return;
			ended = true;
			this.drags -= 1;
			if (this.drags === 0) this.set(HIDDEN);
		};
	};

	/** Whether a release now would move what the drag carries into the floating window. */
	public readonly light = (lit: boolean): void => {
		if (this.drags === 0) return;
		this.set(lit ? LIT : SHOWN);
	};

	private set(state: WorkbenchFloatDropState): void {
		if (this.state === state) return;
		this.state = state;
		for (const listener of this.listeners) listener();
	}
}
