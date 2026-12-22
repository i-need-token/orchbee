/** The element one docked Area stands in, and its place in the layout, which takes that element. */
interface WorkbenchDockedAreaSurface {
	readonly element: HTMLElement;
	/** Attaches the Area's place, which has the element until it goes. */
	readonly standIn: (place: HTMLElement | null) => (() => void) | undefined;
}

/** Moves an element that is in the document to another parent there as it is, where the browser can. */
function moveInto(parent: HTMLElement, element: HTMLElement): void {
	if ('moveBefore' in parent && parent.isConnected && element.isConnected) {
		parent.moveBefore(element, null);
	} else {
		parent.append(element);
	}
}

function focusedInside(element: HTMLElement): HTMLElement | null {
	const focused = element.ownerDocument.activeElement;
	return focused instanceof HTMLElement && element.contains(focused) ? focused : null;
}

/**
 * The elements the docked Areas of Tabs stand in. Each Area has one of its own, which moves to the
 * place the layout has for it, so an Area that opens, closes or moves beside another leaves that one
 * mounted with what it shows, where a new place would start its terminals and pages anew. The element
 * of an Area without a place rests in the document until the layout has one for it or drops it.
 */
export class WorkbenchDockedAreaSurfaces {
	private rest: HTMLElement | null = null;
	private readonly surfaces = new Map<string, WorkbenchDockedAreaSurface>();

	/** Attaches the hidden element where one without a place rests. */
	public readonly attachRest = (rest: HTMLElement | null): void => {
		this.rest = rest;
	};

	public readonly of = (terminalContextId: string): WorkbenchDockedAreaSurface => {
		const known = this.surfaces.get(terminalContextId);
		if (known !== undefined) return known;
		const surface = this.create();
		this.surfaces.set(terminalContextId, surface);
		return surface;
	};

	/** Drops the elements of the Areas that show no more. */
	public readonly retain = (terminalContextIds: ReadonlySet<string>): void => {
		for (const [terminalContextId, { element }] of this.surfaces) {
			if (terminalContextIds.has(terminalContextId)) continue;
			element.remove();
			this.surfaces.delete(terminalContextId);
		}
	};

	private create(): WorkbenchDockedAreaSurface {
		const element = document.createElement('div');
		// A browser that moves an element by taking it out first takes the keys from what it holds.
		let keysLeft: HTMLElement | null = null;
		return {
			element,
			standIn: (place) => {
				if (place === null) return undefined;
				moveInto(place, element);
				const focused = keysLeft;
				keysLeft = null;
				if (focused !== null && focusedInside(element) !== focused) {
					focused.focus({ preventScroll: true });
				}
				return () => {
					if (element.parentNode !== place || this.rest === null) return;
					keysLeft = focusedInside(element);
					moveInto(this.rest, element);
				};
			},
		};
	}
}
