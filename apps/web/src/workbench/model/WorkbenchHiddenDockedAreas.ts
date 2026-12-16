/**
 * The docked Areas of Tabs of the Workspace this window shows that it keeps out of view, by their
 * Terminal Contexts: those behind an Area it maximizes, those it folds for want of room, and on the
 * mobile layout every one but the Area it shows. Their terminals are not in front of the person.
 * This is this window's own, as maximizing and folding are, and none are hidden until it lays out.
 */
export class WorkbenchHiddenDockedAreas {
	private areas: ReadonlySet<string> = new Set();
	private maximizedArea: string | null = null;
	private shownOver: string | null = null;
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): ReadonlySet<string> => this.areas;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	/**
	 * The folded Area shown over the layout, in view but in no place of it, so beside no other Area;
	 * null for none.
	 */
	public over(): string | null {
		return this.shownOver;
	}

	/**
	 * The docked Area maximized over the others, which keep their places in the layout behind it;
	 * null for none.
	 */
	public maximized(): string | null {
		return this.maximizedArea;
	}

	/**
	 * Keeps the Areas hidden now, the folded one shown over the layout and the one maximized; the same
	 * tell no one.
	 */
	public set(areas: readonly string[], over: string | null, maximized: string | null): void {
		if (
			over === this.shownOver &&
			maximized === this.maximizedArea &&
			areas.length === this.areas.size &&
			areas.every((id) => this.areas.has(id))
		) {
			return;
		}
		this.areas = new Set(areas);
		this.shownOver = over;
		this.maximizedArea = maximized;
		for (const listener of this.listeners) listener();
	}
}
