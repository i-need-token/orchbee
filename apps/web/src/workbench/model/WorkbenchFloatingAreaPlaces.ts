import {
	readWorkbenchFloatingAreas,
	writeWorkbenchFloatingAreas,
	type WorkbenchFloatingAreaPlace,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';

/**
 * Where this device keeps each floating window over the terminal area, by its Area of Tabs, from the
 * lowest to the topmost. A window without a place stands at its default one until it moves.
 */
export class WorkbenchFloatingAreaPlaces {
	private places: readonly WorkbenchFloatingAreaPlace[];
	private readonly listeners = new Set<() => void>();
	private readonly storage: WorkbenchLayoutStorage | undefined;

	public constructor(storage: WorkbenchLayoutStorage | undefined) {
		this.storage = storage;
		this.places = readWorkbenchFloatingAreas(storage);
	}

	public readonly getSnapshot = (): readonly WorkbenchFloatingAreaPlace[] => this.places;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** Keeps the places, the topmost last. */
	public readonly keep = (places: readonly WorkbenchFloatingAreaPlace[]): void => {
		this.places = places;
		writeWorkbenchFloatingAreas(this.storage, places);
		for (const listener of this.listeners) listener();
	};

	/**
	 * Puts a window above the others, as a press on it does; whether that changed anything. The shown
	 * windows this device never placed, which stand above the placed ones, take their default places
	 * first, in the order they stand, so the rest stay as they stood.
	 */
	public readonly raise = (
		id: string,
		defaults: readonly WorkbenchFloatingAreaPlace[],
	): boolean => {
		const placed = new Set(this.places.map((place) => place.id));
		const all = [...this.places, ...defaults.filter((place) => !placed.has(place.id))];
		const place = all.find((each) => each.id === id);
		if (place === undefined || (all.length === this.places.length && all.at(-1) === place)) {
			return false;
		}
		this.keep([...all.filter((each) => each !== place), place]);
		return true;
	};

	/** Gives a window that has no place yet its first, above the others. */
	public readonly seed = (place: WorkbenchFloatingAreaPlace): void => {
		if (this.places.some((each) => each.id === place.id)) return;
		this.keep([...this.places, place]);
	};
}
