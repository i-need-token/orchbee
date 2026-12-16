/**
 * The docked Areas of Tabs of the Workspace this window shows that it keeps out of view, by their
 * Terminal Contexts: those behind an Area it maximizes, those it folds for want of room, and on the
 * mobile layout every one but the Area it shows. Their terminals are not in front of the person.
 * This is this window's own, as maximizing and folding are, and none are hidden until it lays out.
 */
export class WorkbenchHiddenDockedAreas {
	private areas: ReadonlySet<string> = new Set();
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): ReadonlySet<string> => this.areas;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	/** Keeps the Areas hidden now; the same ones again tell no one. */
	public set(areas: readonly string[]): void {
		if (areas.length === this.areas.size && areas.every((id) => this.areas.has(id))) return;
		this.areas = new Set(areas);
		for (const listener of this.listeners) listener();
	}
}
