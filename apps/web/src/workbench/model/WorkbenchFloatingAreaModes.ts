/** How a floating window shows: as a window, filling the terminal area, or shrunk to a corner. */
export type WorkbenchFloatingAreaMode = 'expanded' | 'pip' | 'window';

/**
 * How each floating window shows in this window, by its Area of Tabs. It lasts while this window
 * runs: a window that nothing here asked to show, which another window created or a later run finds,
 * starts as picture-in-picture, so the terminal keeps the keys. One that appears while this window
 * waits for a window it asked for starts as a window, so it never flashes as picture-in-picture.
 */
export class WorkbenchFloatingAreaModes {
	private modes: ReadonlyMap<string, WorkbenchFloatingAreaMode> = new Map();
	private expected = 0;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): ReadonlyMap<string, WorkbenchFloatingAreaMode> => this.modes;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	public readonly set = (terminalContextId: string, mode: WorkbenchFloatingAreaMode): void => {
		if (this.modes.get(terminalContextId) === mode) return;
		this.modes = new Map(this.modes).set(terminalContextId, mode);
		for (const listener of this.listeners) listener();
	};

	/** How a window shows; one never shown takes the mode it would first appear with. */
	public readonly modeOf = (terminalContextId: string): WorkbenchFloatingAreaMode =>
		this.modes.get(terminalContextId) ?? (this.expected > 0 ? 'window' : 'pip');

	/** Keeps the mode each window first appeared with, so a later wait never changes it. */
	public readonly adopt = (terminalContextIds: readonly string[]): void => {
		const unseen = terminalContextIds.filter((id) => !this.modes.has(id));
		if (unseen.length === 0) return;
		const modes = new Map(this.modes);
		for (const id of unseen) modes.set(id, this.modeOf(id));
		this.modes = modes;
		for (const listener of this.listeners) listener();
	};

	/** Waits for a window this window asked for, until the returned function runs. */
	public readonly expect = (): (() => void) => {
		this.expected += 1;
		let waiting = true;
		return () => {
			if (!waiting) return;
			waiting = false;
			this.expected -= 1;
		};
	};

	/** Shows a window this window opened, or opens a file into, unless it already fills the area. */
	public readonly show = (terminalContextId: string): void => {
		if (this.modes.get(terminalContextId) === 'expanded') return;
		this.set(terminalContextId, 'window');
	};
}
