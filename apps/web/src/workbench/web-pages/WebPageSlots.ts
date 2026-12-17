import { runningPointerDrags } from '../../pointer-drag';
import type {
	WorkbenchWebPageSlot,
	WorkbenchWebPageSlotHandlers,
	WorkbenchWebPageSlotPlacement,
	WorkbenchWebPageSlotRegistration,
	WorkbenchWebPages,
} from '../types/workbench-web-pages';
import { isWorkbenchExclusiveFocusTarget } from '../utils/workbench-focus-dom';

/** A floating window, whose pages show over the docked Areas and under the windows above it. */
const FLOATING_WINDOW = '[data-slot="workbench-floating-window"]';
/** The window's Peek, whose page shows over every Area and floating window. */
const PEEK = '[data-slot="workbench-web-peek"]';
/** What holds a page above the docked Areas: a floating window or the Peek. */
const RAISED = `${FLOATING_WINDOW}, ${PEEK}`;

/**
 * The window's own layers that show over Panels: floating windows and their picture-in-picture
 * cards, the Peek and the layout it dims, the file overlay, Settings, and what covers a Session that
 * ended.
 */
const WINDOW_LAYERS = [
	FLOATING_WINDOW,
	'[data-slot="workbench-floating-pip"]',
	PEEK,
	'[data-slot="workbench-web-peek-scrim"]',
	'[data-slot="file-overlay-frame"]',
	'[data-slot="file-overlay-edge"]',
	'[data-slot="file-overlay-scrim"]',
	'[data-slot="terminal-settings-surface"]',
	'[data-slot="session-stopped"]',
	'[data-slot="session-disconnected-status"]',
].join(', ');

/** What shows over a page without hiding it: the dim of a Panel without focus, which a page cannot show. */
const SEEN_THROUGH = '[data-slot="workbench-panel-focus-scrim"]';

/** Elements of the document head that a body may hold, which never show. */
const NEVER_SHOWN = new Set(['LINK', 'META', 'NOSCRIPT', 'SCRIPT', 'STYLE', 'TEMPLATE']);

/** How deep and how many elements a layer outside the application is read to find what it draws. */
const PORTAL_DEPTH = 4;
const PORTAL_ELEMENTS = 64;

/** Where in a page's place the window looks for something it draws there that no layer names. */
const PROBES = [0.1, 0.5, 0.9];

interface Registration {
	readonly contentId: string;
	readonly handlers: WorkbenchWebPageSlotHandlers;
	placement: WorkbenchWebPageSlotPlacement | null;
}

interface Box {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

interface Shown {
	readonly box: Box;
	readonly element: HTMLElement;
	readonly floating: Element | null;
	readonly registration: Registration;
}

function overlaps(left: Box, right: Box): boolean {
	return (
		left.left < right.right &&
		right.left < left.right &&
		left.top < right.bottom &&
		right.top < left.bottom
	);
}

function shows(element: Element): boolean {
	return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function drawn(element: Element): Box | null {
	const box = element.getBoundingClientRect();
	return box.width >= 1 && box.height >= 1 && shows(element) ? box : null;
}

/** The height of a popup's header as the bridge takes it, whole pixels up to 256. */
function popupHeaderHeight(header: HTMLElement | null): number {
	if (header === null || !header.isConnected) return 0;
	return Math.min(256, Math.max(0, Math.round(header.getBoundingClientRect().height)));
}

/**
 * Where a page's Panels show it, in Desktop's terms: each page's place in the viewport, bottom to
 * top, and whether anything of the window covers any of it, which the page, drawn over the window,
 * would hide. Desktop shows a covered page as a still, or not at all.
 *
 * A page counts as covered by what the document puts beside the application, as menus, dialogs and
 * tooltips are; by the window's own layers over its Panel; by a drag; by an ancestor that clips its
 * place; by whatever the window draws where a probe of its place lands; and by what its Panel says it
 * draws over it. A Panel without focus dims, which a page cannot show, so its dim covers nothing.
 */
export class WebPageSlots {
	#covered: ReadonlySet<string> = new Set();
	readonly #coveredListeners = new Set<() => void>();
	readonly #document: Document;
	readonly #focusRequests = new Map<string, Element>();
	#frame: number | null = null;
	#mutations: MutationObserver | null = null;
	readonly #port: Pick<WorkbenchWebPages, 'focus' | 'layout'>;
	readonly #registrations = new Set<Registration>();
	#resizes: ResizeObserver | null = null;
	#stopFollowing: (() => void) | null = null;

	constructor(port: Pick<WorkbenchWebPages, 'focus' | 'layout'>, ownerDocument: Document) {
		this.#port = port;
		this.#document = ownerDocument;
	}

	/** Gives a page in a Panel the window's word on it. */
	readonly register = (
		contentId: string,
		handlers: WorkbenchWebPageSlotHandlers,
	): WorkbenchWebPageSlotRegistration => {
		const registration: Registration = { contentId, handlers, placement: null };
		this.#registrations.add(registration);
		this.#follow();
		return {
			dispose: () => {
				if (!this.#registrations.delete(registration)) return;
				this.#observe(registration.placement, null);
				this.#focusRequests.delete(contentId);
				// A Panel that shows its page again in the same frame, as one that moves does, keeps it shown.
				this.#schedule();
			},
			place: (placement) => {
				if (!this.#registrations.has(registration)) return;
				this.#observe(registration.placement, placement);
				registration.placement = placement;
				this.#schedule();
			},
		};
	};

	readonly focus = (contentId: string, keepIn: Element): void => {
		this.#focusRequests.set(contentId, keepIn);
		this.#schedule();
	};

	readonly isCovered = (contentId: string): boolean => this.#covered.has(contentId);

	readonly subscribeCovered = (listener: () => void): (() => void) => {
		this.#coveredListeners.add(listener);
		return () => this.#coveredListeners.delete(listener);
	};

	/** A page key that takes the person into the page's own find or address field. */
	command(contentId: string, command: 'find' | 'focus-address'): void {
		this.#handlersOf(contentId)?.onCommand(command);
	}

	/** The page took the keyboard, as a press in it does. */
	focused(contentId: string): void {
		this.#handlersOf(contentId)?.onFocused();
	}

	#handlersOf(contentId: string): WorkbenchWebPageSlotHandlers | null {
		let found: Registration | null = null;
		for (const registration of this.#registrations) {
			if (registration.contentId !== contentId) continue;
			if (found === null || registration.placement !== null) found = registration;
		}
		return found?.handlers ?? null;
	}

	/** Follows the size of a page's place and of its popup's header. */
	#observe(
		before: WorkbenchWebPageSlotPlacement | null,
		after: WorkbenchWebPageSlotPlacement | null,
	): void {
		const resizes = this.#resizes;
		if (resizes === null) return;
		const followed = (placement: WorkbenchWebPageSlotPlacement | null): Set<HTMLElement> =>
			new Set(
				[placement?.element, placement?.popupHeader].filter(
					(element) => element instanceof HTMLElement,
				),
			);
		const was = followed(before);
		const is = followed(after);
		for (const element of was) if (!is.has(element)) resizes.unobserve(element);
		for (const element of is) if (!was.has(element)) resizes.observe(element);
	}

	/** Follows what moves or covers a page while any Panel shows one. */
	#follow(): void {
		if (this.#stopFollowing !== null) return;
		const view = this.#document.defaultView;
		const schedule = (): void => this.#schedule();
		this.#resizes = new ResizeObserver(schedule);
		for (const { placement } of this.#registrations) this.#observe(null, placement);
		this.#mutations = new MutationObserver(schedule);
		this.#mutations.observe(this.#document.body, {
			attributeFilter: ['class', 'data-state', 'hidden', 'inert', 'open', 'style'],
			attributes: true,
			childList: true,
			subtree: true,
		});
		view?.addEventListener('resize', schedule);
		this.#document.addEventListener('scroll', schedule, true);
		this.#document.addEventListener('transitionend', schedule, true);
		this.#document.addEventListener('animationend', schedule, true);
		const stopDrags = runningPointerDrags(this.#document).subscribe(schedule);
		this.#stopFollowing = () => {
			view?.removeEventListener('resize', schedule);
			this.#document.removeEventListener('scroll', schedule, true);
			this.#document.removeEventListener('transitionend', schedule, true);
			this.#document.removeEventListener('animationend', schedule, true);
			stopDrags();
		};
	}

	#unfollow(): void {
		this.#stopFollowing?.();
		this.#stopFollowing = null;
		this.#resizes?.disconnect();
		this.#resizes = null;
		this.#mutations?.disconnect();
		this.#mutations = null;
		if (this.#frame !== null) this.#document.defaultView?.cancelAnimationFrame(this.#frame);
		this.#frame = null;
	}

	#schedule(): void {
		if (this.#frame !== null || this.#stopFollowing === null) return;
		const view = this.#document.defaultView;
		if (view === null) return;
		this.#frame = view.requestAnimationFrame(() => {
			this.#frame = null;
			this.#flush();
		});
	}

	#flush(): void {
		const shown = new Map<string, Shown>();
		for (const registration of this.#registrations) {
			const element = registration.placement?.element;
			if (element === undefined || !element.isConnected) continue;
			const box = drawn(element);
			if (box === null) continue;
			shown.set(registration.contentId, {
				box: {
					bottom: Math.round(box.bottom),
					left: Math.round(box.left),
					right: Math.round(box.right),
					top: Math.round(box.top),
				},
				element,
				floating: element.closest(RAISED),
				registration,
			});
		}
		const ordered = [...shown.values()].sort((left, right) => this.#compare(left, right));
		const dragging = runningPointerDrags(this.#document).runs();
		const layers = ordered.length === 0 ? [] : this.#layers(ordered);
		const covered = new Set<string>();
		const slots: WorkbenchWebPageSlot[] = ordered.map((each) => {
			const { box, registration } = each;
			const isCovered =
				dragging || registration.placement?.covered === true || this.#coveredInWindow(each, layers);
			if (isCovered) covered.add(registration.contentId);
			return {
				bounds: {
					height: box.bottom - box.top,
					width: box.right - box.left,
					x: box.left,
					y: box.top,
				},
				contentId: registration.contentId,
				covered: isCovered,
				popupHeaderHeight: popupHeaderHeight(registration.placement?.popupHeader ?? null),
			};
		});
		this.#port.layout(slots);
		this.#publishCovered(covered);
		this.#answerFocusRequests(shown, covered);
		// With no page left to show, every page hides, keeping running, and nothing is followed.
		if (this.#registrations.size === 0) this.#unfollow();
	}

	/**
	 * Docked pages first, in the document's order, then each floating window's from the lowest, and
	 * the Peek's last.
	 */
	#compare(left: Shown, right: Shown): number {
		const leftLayer = this.#layerOf(left.floating);
		const rightLayer = this.#layerOf(right.floating);
		if (leftLayer !== rightLayer) return leftLayer - rightLayer;
		const position = left.element.compareDocumentPosition(right.element);
		if ((position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) return -1;
		if ((position & Node.DOCUMENT_POSITION_PRECEDING) !== 0) return 1;
		return 0;
	}

	#layerOf(floating: Element | null): number {
		if (floating === null) return Number.NEGATIVE_INFINITY;
		if (floating.matches(PEEK)) return Number.POSITIVE_INFINITY;
		const zIndex = Number.parseInt(
			this.#document.defaultView?.getComputedStyle(floating).zIndex ?? '',
			10,
		);
		return Number.isNaN(zIndex) ? 0 : zIndex;
	}

	/**
	 * What the document draws over Panels: what it puts beside the application, read to a few levels
	 * since a menu's own box often holds nothing, and the window's own layers.
	 */
	#layers(shown: readonly Shown[]): readonly {
		readonly beside: boolean;
		readonly box: Box;
		readonly element: Element;
	}[] {
		const { body } = this.#document;
		const roots = new Set<Element>();
		for (const { element } of shown) {
			let root: Element = element;
			while (root.parentElement !== null && root.parentElement !== body) root = root.parentElement;
			roots.add(root);
		}
		const layers: { readonly beside: boolean; readonly box: Box; readonly element: Element }[] = [];
		for (const child of body.children) {
			if (roots.has(child) || NEVER_SHOWN.has(child.tagName) || !shows(child)) continue;
			let level: Element[] = [child];
			let read = 0;
			for (let depth = 0; depth < PORTAL_DEPTH && level.length > 0; depth += 1) {
				const next: Element[] = [];
				for (const element of level) {
					if (read >= PORTAL_ELEMENTS) break;
					read += 1;
					const box = drawn(element);
					if (box !== null) layers.push({ beside: true, box, element: child });
					else next.push(...element.children);
				}
				level = next;
			}
		}
		for (const element of this.#document.querySelectorAll(WINDOW_LAYERS)) {
			const box = drawn(element);
			if (box !== null) layers.push({ beside: false, box, element });
		}
		return layers;
	}

	#coveredInWindow(
		{ box, element, floating }: Shown,
		layers: readonly { readonly beside: boolean; readonly box: Box; readonly element: Element }[],
	): boolean {
		if (this.#clipped(element, box)) return true;
		for (const layer of layers) {
			if (!overlaps(layer.box, box)) continue;
			if (layer.element.contains(element) || element.contains(layer.element)) continue;
			// What the document puts beside the application shows over all of it, and a window's own
			// layer over every docked Area; between floating windows, the one on top at the overlap.
			if (layer.beside || floating === null) return true;
			const top = this.#topAt(
				(Math.max(layer.box.left, box.left) + Math.min(layer.box.right, box.right)) / 2,
				(Math.max(layer.box.top, box.top) + Math.min(layer.box.bottom, box.bottom)) / 2,
			);
			if (top === null || !floating.contains(top)) return true;
		}
		for (const across of PROBES) {
			for (const down of PROBES) {
				const top = this.#topAt(
					box.left + (box.right - box.left) * across,
					box.top + (box.bottom - box.top) * down,
				);
				if (top !== null && !element.contains(top)) return true;
			}
		}
		return false;
	}

	/** What the document shows on top at a point, past what shows a page through it. */
	#topAt(x: number, y: number): Element | null {
		return (
			this.#document.elementsFromPoint(x, y).find((each) => each.closest(SEEN_THROUGH) === null) ??
			null
		);
	}

	/** Whether an ancestor that clips what overflows it hides any of the page's place. */
	#clipped(element: Element, box: Box): boolean {
		const view = this.#document.defaultView;
		if (view === null) return false;
		for (
			let ancestor = element.parentElement;
			ancestor !== null && ancestor !== this.#document.body;
			ancestor = ancestor.parentElement
		) {
			const { overflowX, overflowY } = view.getComputedStyle(ancestor);
			if (overflowX === 'visible' && overflowY === 'visible') continue;
			const clip = ancestor.getBoundingClientRect();
			if (
				box.left < Math.floor(clip.left) ||
				box.top < Math.floor(clip.top) ||
				box.right > Math.ceil(clip.right) ||
				box.bottom > Math.ceil(clip.bottom)
			) {
				return true;
			}
		}
		return false;
	}

	#publishCovered(covered: ReadonlySet<string>): void {
		const before = this.#covered;
		if (before.size === covered.size && [...covered].every((contentId) => before.has(contentId))) {
			return;
		}
		this.#covered = covered;
		for (const listener of this.#coveredListeners) listener();
	}

	/**
	 * Gives the keyboard to each page asked for once it shows: unless it is covered, or the window's
	 * focus moved meanwhile into the page's own controls, or into a dialog or a menu.
	 */
	#answerFocusRequests(shown: ReadonlyMap<string, Shown>, covered: ReadonlySet<string>): void {
		for (const [contentId, keepIn] of this.#focusRequests) {
			if (!shown.has(contentId)) continue;
			this.#focusRequests.delete(contentId);
			const active = this.#document.activeElement;
			if (covered.has(contentId)) continue;
			if (active !== null && (keepIn.contains(active) || isWorkbenchExclusiveFocusTarget(active))) {
				continue;
			}
			this.#port.focus(contentId);
		}
	}
}
