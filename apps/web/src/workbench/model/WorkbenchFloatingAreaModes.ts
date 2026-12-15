/** How a floating window shows: as a window, filling the terminal area, or shrunk to a corner. */
export type WorkbenchFloatingAreaMode = 'expanded' | 'pip' | 'window';

/**
 * How each floating window shows in this window, by its Area of Tabs. It lasts while this window
 * runs: a window that nothing here asked to show, which another window created or a later run finds,
 * starts as picture-in-picture, so the terminal keeps the keys.
 */
export class WorkbenchFloatingAreaModes {
	private modes: ReadonlyMap<string, WorkbenchFloatingAreaMode> = new Map();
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

	/** Shows a window this window opened, or opens a file into, unless it already fills the area. */
	public readonly show = (terminalContextId: string): void => {
		if (this.modes.get(terminalContextId) === 'expanded') return;
		this.set(terminalContextId, 'window');
	};
}
