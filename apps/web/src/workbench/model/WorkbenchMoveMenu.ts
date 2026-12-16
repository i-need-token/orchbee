/** The content whose Move to menu shows, by its full place. */
export interface WorkbenchContentMoveMenuTarget {
	readonly contentId: string;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** The Tab whose Move to menu shows, by its Area of Tabs. */
export interface WorkbenchTabMoveMenuTarget {
	readonly tabId: string;
	readonly terminalContextId: string;
}

/**
 * Which item's Move to menu the keyboard opened in this window, if any: what holds the item, a
 * content's Panel or a Tab's row, shows the menu beside it until the menu closes.
 */
export class WorkbenchMoveMenu<Target> {
	private target: Target | null = null;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): Target | null => this.target;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	public readonly open = (target: Target): void => {
		this.target = target;
		for (const listener of this.listeners) listener();
	};

	public readonly close = (): void => {
		if (this.target === null) return;
		this.target = null;
		for (const listener of this.listeners) listener();
	};
}

export type WorkbenchContentMoveMenu = WorkbenchMoveMenu<WorkbenchContentMoveMenuTarget>;

export type WorkbenchTabMoveMenu = WorkbenchMoveMenu<WorkbenchTabMoveMenuTarget>;
