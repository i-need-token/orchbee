import type { WorkbenchDragGhost } from '../types/workbench-drag-ghost';

/** Where a release would put a Tab in an Area's Tab row. */
interface WorkbenchTabPlace {
	readonly ghost: WorkbenchDragGhost;
	/** The Tab it stands before, by its place in the Area's order; the end past the last one. */
	readonly index: number;
	/**
	 * Whether the drag is over what the Area shows rather than over the row, so that all of it lights
	 * up as the place it takes.
	 */
	readonly overContent: boolean;
	/** Whether it stands among the pinned Tabs. */
	readonly pinned: boolean;
	/**
	 * Its exact place in the row, given for a Tab back over its own one, whose row alone orders it
	 * among the views this window holds beside the Area's Tabs.
	 */
	readonly rowIndex?: number | undefined;
	readonly terminalContextId: string;
}

/** The Tab a release would put in an Area's Tab row. */
export interface WorkbenchTabLandingPlace extends WorkbenchTabPlace {
	/** The Tabs that row held as the drag came there, among which the one it puts there is new. */
	readonly among: ReadonlySet<string>;
}

const NO_TABS: ReadonlySet<string> = new Set();

/**
 * What the Areas' Tab rows show of a running drag: the Tabs it takes along, faded where they stand,
 * and the Tab a release would put in a row, in the room that row opens for it, whether the drag is
 * over the row or over what its Area shows. Only one place in the window takes a drag at a time, so
 * the window has one.
 */
export class WorkbenchTabRowDrag {
	private place: WorkbenchTabLandingPlace | null = null;
	private taken = NO_TABS;
	private readonly listeners = new Set<() => void>();
	private readonly readTabIds: (terminalContextId: string) => readonly string[];

	/** `readTabIds` names the Tabs an Area holds now, in their row's order. */
	public constructor(readTabIds: (terminalContextId: string) => readonly string[]) {
		this.readTabIds = readTabIds;
	}

	/** The Tabs a running drag takes along, whichever Area holds them. */
	public readonly carried = (): ReadonlySet<string> => this.taken;

	/** A drag of `tabIds` started; the returned function ends it. */
	public readonly carry = (tabIds: readonly string[]): (() => void) => {
		const taken = new Set(tabIds);
		this.taken = taken;
		this.announce();
		return () => {
			if (this.taken !== taken) return;
			this.taken = NO_TABS;
			this.announce();
		};
	};

	/** A release now would put a Tab at `place`; null for a drag that is over no such place any more. */
	public readonly land = (place: WorkbenchTabPlace | null): void => {
		const { place: before } = this;
		if (
			(before === null && place === null) ||
			(before !== null &&
				place !== null &&
				before.ghost === place.ghost &&
				before.index === place.index &&
				before.overContent === place.overContent &&
				before.pinned === place.pinned &&
				before.rowIndex === place.rowIndex &&
				before.terminalContextId === place.terminalContextId)
		) {
			return;
		}
		this.place =
			place === null
				? null
				: { ...place, among: new Set(this.readTabIds(place.terminalContextId)) };
		this.announce();
	};

	/** The Tab a release would put in the Area `terminalContextId`; null for any other Area. */
	public readonly landing = (
		terminalContextId: string | undefined,
	): WorkbenchTabLandingPlace | null =>
		this.place?.terminalContextId === terminalContextId ? this.place : null;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	private announce(): void {
		for (const listener of this.listeners) listener();
	}
}
