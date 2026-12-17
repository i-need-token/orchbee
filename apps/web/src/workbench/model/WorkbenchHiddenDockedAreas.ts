/**
 * The docked Areas of Tabs of the Workspace this window shows that it keeps out of view, by their
 * Terminal Contexts: those behind an Area it maximizes, and on the mobile layout every one but the
 * Area it shows. Their terminals are not in front of the person. This is this window's own, as
 * maximizing is, and none are hidden until it lays out.
 */
export class WorkbenchHiddenDockedAreas {
	private areas: ReadonlySet<string> = new Set();
	private maximizedArea: string | null = null;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): ReadonlySet<string> => this.areas;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	/**
	 * The docked Area maximized over the others, which keep their places in the layout behind it;
	 * null for none.
	 */
	public maximized(): string | null {
		return this.maximizedArea;
	}

	/** Keeps the Areas hidden now and the one maximized; the same tell no one. */
	public set(areas: readonly string[], maximized: string | null): void {
		if (
			maximized === this.maximizedArea &&
			areas.length === this.areas.size &&
			areas.every((id) => this.areas.has(id))
		) {
			return;
		}
		this.areas = new Set(areas);
		this.maximizedArea = maximized;
		for (const listener of this.listeners) listener();
	}
}
