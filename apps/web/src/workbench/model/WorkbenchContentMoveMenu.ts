/** The content whose Move to menu shows, by its full place. */
export interface WorkbenchContentMoveMenuTarget {
	readonly contentId: string;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/**
 * Which content's Move to menu the keyboard opened in this window, if any: the Panel that holds it
 * shows the menu beside the content's tab until the menu closes.
 */
export class WorkbenchContentMoveMenu {
	private target: WorkbenchContentMoveMenuTarget | null = null;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): WorkbenchContentMoveMenuTarget | null => this.target;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	public readonly open = (target: WorkbenchContentMoveMenuTarget): void => {
		this.target = target;
		for (const listener of this.listeners) listener();
	};

	public readonly close = (): void => {
		if (this.target === null) return;
		this.target = null;
		for (const listener of this.listeners) listener();
	};
}
