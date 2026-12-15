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

	/** Gives a window that has no place yet its first, above the others. */
	public readonly seed = (place: WorkbenchFloatingAreaPlace): void => {
		if (this.places.some((each) => each.id === place.id)) return;
		this.keep([...this.places, place]);
	};
}
