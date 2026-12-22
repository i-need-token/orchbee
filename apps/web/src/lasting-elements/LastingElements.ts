/** A place that shows an element. */
interface LastingPlace {
	readonly parent: HTMLElement;
	/** Whether another place that shows the element keeps it, as this one is not in sight yet. */
	readonly waits: boolean;
}

/** An element that shows in one place after another. */
interface LastingElement {
	readonly element: HTMLElement;
	/**
	 * Attaches a place, which has the element until it goes or another one attaches. One that waits
	 * has it only while no other does.
	 */
	readonly standIn: (parent: HTMLElement | null, waits?: boolean) => (() => void) | undefined;
}

interface LastingElementsOptions {
	/**
	 * Whether an element between two places lets go of the keys, which its next place gives back, so
	 * that one that stays without a place never has them; else it keeps them all along.
	 */
	readonly restsWithoutKeys?: boolean;
}

const INLINE_SIZE = '--ob-comp-lasting-element-inline-size';
const BLOCK_SIZE = '--ob-comp-lasting-element-block-size';

/** Moves an element that is in the document to another parent there as it is, where the browser can. */
function moveInto(parent: HTMLElement, element: HTMLElement): void {
	if ('moveBefore' in parent && parent.isConnected && element.isConnected) {
		parent.moveBefore(element, null);
		// Its frames are laid out here at once: a page whose frame has no box yet as it next draws lets
		// go of its own layout, and of where it was scrolled with it.
		for (const frame of element.querySelectorAll('iframe')) frame.getBoundingClientRect();
	} else {
		parent.append(element);
	}
}

function focusedInside(element: HTMLElement): HTMLElement | null {
	const focused = element.ownerDocument.activeElement;
	return focused instanceof HTMLElement && element.contains(focused) ? focused : null;
}

/**
 * Elements that last while the places that show them come and go, each by its key. What is drawn into
 * one, as through a portal, stays mounted as it moves from place to place, where a new place would
 * start its terminals, pages and editors anew. An element without a place rests in the document, as
 * large as the last one had it, until one takes it or its owner drops it.
 */
export class LastingElements<Key> {
	private readonly elements = new Map<Key, LastingElement>();
	private rest: HTMLElement | null = null;
	private readonly restsWithoutKeys: boolean;
	/** The size each place last showed at. */
	private readonly sizes = new WeakMap<Node, DOMRectReadOnly>();
	private readonly sizing =
		typeof ResizeObserver === 'function'
			? new ResizeObserver((entries) => {
					for (const { contentRect, target } of entries) {
						if (contentRect.width > 0 && contentRect.height > 0) {
							this.sizes.set(target, contentRect);
						}
					}
				})
			: null;

	public constructor({ restsWithoutKeys = false }: LastingElementsOptions = {}) {
		this.restsWithoutKeys = restsWithoutKeys;
	}

	/** Attaches the element, out of sight, where those without a place rest, until the cleanup it answers. */
	public readonly attachRest = (rest: HTMLElement | null): (() => void) => {
		this.rest = rest;
		const view = rest?.ownerDocument.defaultView;
		if (this.restsWithoutKeys) view?.addEventListener('focusin', this.refuseKeys, true);
		return () => {
			view?.removeEventListener('focusin', this.refuseKeys, true);
			this.rest = null;
		};
	};

	public readonly of = (key: Key): LastingElement => {
		const known = this.elements.get(key);
		if (known !== undefined) return known;
		const lasting = this.create();
		this.elements.set(key, lasting);
		return lasting;
	};

	/** Drops every other element. */
	public readonly retain = (keys: ReadonlySet<Key>): void => {
		for (const [key, { element }] of this.elements) {
			if (keys.has(key)) continue;
			element.remove();
			this.elements.delete(key);
		}
	};

	/**
	 * Takes the keys from an element at rest before anything hears that it has them. React gives them
	 * back to what had them before a change that put it here, and a video takes them even out of sight.
	 */
	private readonly refuseKeys = (event: FocusEvent): void => {
		const { target } = event;
		if (!(target instanceof HTMLElement) || this.rest?.contains(target) !== true) return;
		event.stopImmediatePropagation();
		target.blur();
	};

	private create(): LastingElement {
		const element = document.createElement('div');
		const places: LastingPlace[] = [];
		// What had the keys as the element left its last place, until the next one of the same change.
		let keysLeft: HTMLElement | null = null;
		const settle = (): void => {
			const place = places.filter(({ waits }) => !waits).at(-1) ?? places.at(-1);
			const parent = place?.parent ?? this.rest;
			if (parent === null || element.parentNode === parent) return;
			const focused = focusedInside(element) ?? keysLeft;
			const size = element.parentNode === null ? undefined : this.sizes.get(element.parentNode);
			if (size !== undefined) {
				element.style.setProperty(INLINE_SIZE, `${String(size.width)}px`);
				element.style.setProperty(BLOCK_SIZE, `${String(size.height)}px`);
			}
			moveInto(parent, element);
			if (place === undefined) {
				keysLeft = focused;
				if (this.restsWithoutKeys) focusedInside(element)?.blur();
				queueMicrotask(() => {
					keysLeft = null;
				});
				return;
			}
			// A browser that moves an element by taking it out first takes the keys from what it holds.
			keysLeft = null;
			if (focused !== null && focusedInside(element) !== focused) {
				focused.focus({ preventScroll: true });
			}
		};
		return {
			element,
			standIn: (parent, waits = false) => {
				if (parent === null) return undefined;
				const place = { parent, waits };
				places.push(place);
				this.sizing?.observe(parent);
				settle();
				return () => {
					this.sizing?.unobserve(parent);
					places.splice(places.indexOf(place), 1);
					settle();
				};
			},
		};
	}
}
