import { runningPointerDrags } from '../../pointer-drag';
import type {
	WorkbenchWebPageSlot,
	WorkbenchWebPageSlotHandlers,
	WorkbenchWebPageSlotPlacement,
	WorkbenchWebPageSlotRegistration,
	WorkbenchWebPageStand,
	WorkbenchWebPages,
} from '../types/workbench-web-pages';
import { isWorkbenchExclusiveFocusTarget } from '../utils/workbench-focus-dom';

/** The floating window's layer, whose pages show over the docked Areas. */
const FLOATING_WINDOW = '[data-slot="floating-frame-layer"]';
/** The window's Peek, whose page shows over every Area and the floating window. */
const PEEK = '[data-slot="workbench-web-peek"]';
/** What holds a page above the docked Areas: the floating window or the Peek. */
const RAISED = `${FLOATING_WINDOW}, ${PEEK}`;
/** The floating window while it is picture-in-picture, which shows a picture of its pages. */
const SMALL_WINDOW = '[data-slot="floating-frame"][data-pip]';
/** The floating window on its way into picture-in-picture or out of it, as its pages cannot follow. */
const MOVING_WINDOW = '[data-slot="floating-frame"][data-motion]';

/**
 * The window's own layers that show over Panels: the floating window, the bar of a chosen link, which
 * stands past the edge of its Panel where that is narrow, the Peek and the layout it dims, Settings,
 * and what covers a Session that ended.
 */
const WINDOW_LAYERS = [
	'[data-slot="floating-frame"]',
	'[data-slot="floating-frame-edge"]',
	'[data-slot="link-bar"]',
	PEEK,
	'[data-slot="workbench-web-peek-scrim"]',
	'[data-slot="terminal-settings-surface"]',
	'[data-slot="session-stopped"]',
	'[data-slot="session-disconnected-status"]',
].join(', ');

/** What the window says in its corner, over whatever shows there: its status line and its cards. */
const NOTICES = '[data-slot="workbench-status-notice"], [data-slot="workbench-notification-cards"]';

/** What shows over a page without hiding it: the dim of a Panel without focus, which a page cannot show. */
const SEEN_THROUGH = '[data-slot="workbench-panel-focus-scrim"]';

/** Elements of the document head that a body may hold, which never show. */
const NEVER_SHOWN = new Set(['LINK', 'META', 'NOSCRIPT', 'SCRIPT', 'STYLE', 'TEMPLATE']);

/** How deep and how many elements a layer outside the application is read to find what it draws. */
const PORTAL_DEPTH = 4;
const PORTAL_ELEMENTS = 64;

/** Where in a page's place the window looks for something it draws there that no layer names. */
const PROBES = [0.1, 0.5, 0.9];

/** How far a page keeps from picture-in-picture beside it, in px. */
const SMALL_WINDOW_GAP = 12;
/** How far a page keeps from a notice, in px, which itself keeps as far from the window's edge. */
const NOTICE_GAP = 8;
/** The least share of its place that a page shows in beside what stands over it. */
const LEAST_SHARE_BESIDE = 0.4;
/**
 * How long a notice stands before a page makes room for it, in ms. The hint between the two steps of
 * a shortcut comes and goes faster, and would only make the page jump.
 */
const NOTICE_STANDS_MILLISECONDS = 300;

interface Box {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

interface Registration {
	readonly contentId: string;
	readonly handlers: WorkbenchWebPageSlotHandlers;
	/** Where its Panel last laid it out at full size, which it keeps while a picture of it shows. */
	laidOut: Box | null;
	placement: WorkbenchWebPageSlotPlacement | null;
}

/** A page that waits for the keyboard, unless the focus is by then in its own controls, `keepIn`. */
interface FocusRequest {
	readonly keepIn: Element;
}

interface Shown {
	readonly box: Box;
	readonly element: HTMLElement;
	readonly floating: Element | null;
	/** Whether the floating window shows a picture of it, as picture-in-picture does. */
	readonly picture: boolean;
	readonly registration: Registration;
	readonly stand: WorkbenchWebPageStand | null;
}

/** Something the document draws over Panels, and whether it shows over all of the application. */
interface Layer {
	readonly beside: boolean;
	readonly box: Box;
	readonly element: Element;
}

function overlaps(left: Box, right: Box): boolean {
	return (
		left.left < right.right &&
		right.left < left.right &&
		left.top < right.bottom &&
		right.top < left.bottom
	);
}

function areaOf(box: Box): number {
	return Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);
}

/**
 * The largest part of `place` beside what stands over it, `gap` px away, where a page under it stays
 * in use: picture-in-picture and a notice stand there while the person works beside them. Null where
 * too little is left.
 */
function largestBeside(place: Box, over: Box, gap: number): Box | null {
	const parts: readonly Box[] = [
		{ ...place, bottom: Math.floor(over.top) - gap },
		{ ...place, top: Math.ceil(over.bottom) + gap },
		{ ...place, right: Math.floor(over.left) - gap },
		{ ...place, left: Math.ceil(over.right) + gap },
	];
	const largest = parts.reduce((left, right) => (areaOf(right) > areaOf(left) ? right : left));
	return areaOf(largest) < LEAST_SHARE_BESIDE * areaOf(place) ? null : largest;
}

/** Where a page shows beside the notices over `place`, keeping what it already gave up, `given`. */
function besideNotices(place: Box, notices: readonly Layer[], given: Box | null): Box | null {
	let shown = given;
	for (const { box } of notices) {
		const now = shown ?? place;
		if (overlaps(now, box)) shown = largestBeside(now, box, NOTICE_GAP) ?? shown;
	}
	return shown;
}

/** Which edge of `place` the part `box` of it stands at, when not at the top left. */
function standOf(place: Box, box: Box): WorkbenchWebPageStand | null {
	if (box.top > place.top) return 'bottom';
	return box.left > place.left ? 'right' : null;
}

function shows(element: Element): boolean {
	return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function boxOf(element: Element): Box | null {
	const box = element.getBoundingClientRect();
	return box.width >= 1 && box.height >= 1 ? box : null;
}

function drawn(element: Element): Box | null {
	const box = boxOf(element);
	return box !== null && shows(element) ? box : null;
}

/**
 * Where an element of picture-in-picture is. Picture-in-picture fades in from nothing, and a page
 * hidden even for that moment would leave no still to show in it.
 */
function drawnInSmallWindow(element: Element): Box | null {
	return element.checkVisibility({ visibilityProperty: true }) ? boxOf(element) : null;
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
 *
 * Picture-in-picture stands over the docked Areas while the person works in them, so a page under it
 * gives it room and stays in use, rather than turn into a still. Of its own pages it shows a picture,
 * so each is covered there and keeps the size it has in the large window, which shows it again once it
 * stands in its place. What the window says in its corner gets room the same way, in any Area.
 */
export class WebPageSlots {
	/** The pages covered, and where each stands in its place. */
	#covered: ReadonlyMap<string, WorkbenchWebPageStand | null> = new Map();
	readonly #coveredListeners = new Set<() => void>();
	readonly #document: Document;
	readonly #focusRequests = new Map<string, FocusRequest>();
	#frame: number | null = null;
	#mutations: MutationObserver | null = null;
	/** The elements whose notices are followed. */
	#noticeElements: readonly Element[] = [];
	/** Whether the notices shown have stood long enough. */
	#noticesStand = false;
	/** What waits until they have; null while no notice shows. */
	#noticesWait: ReturnType<typeof setTimeout> | null = null;
	readonly #port: Pick<WorkbenchWebPages, 'focus' | 'focusWindow' | 'layout'>;
	readonly #registrations = new Set<Registration>();
	#resizes: ResizeObserver | null = null;
	readonly #stepAside: (shareLeft: (small: Box) => number) => void;
	#stopFollowing: (() => void) | null = null;

	constructor(
		port: Pick<WorkbenchWebPages, 'focus' | 'focusWindow' | 'layout'>,
		ownerDocument: Document,
		stepAside: (shareLeft: (small: Box) => number) => void,
	) {
		this.#port = port;
		this.#document = ownerDocument;
		this.#stepAside = stepAside;
	}

	/** Gives a page in a Panel the window's word on it. */
	readonly register = (
		contentId: string,
		handlers: WorkbenchWebPageSlotHandlers,
	): WorkbenchWebPageSlotRegistration => {
		const registration: Registration = { contentId, handlers, laidOut: null, placement: null };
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

	readonly focus = (contentId: string, keepIn: Element): (() => void) => {
		const request = { keepIn };
		this.#focusRequests.set(contentId, request);
		this.#schedule();
		return () => {
			if (this.#focusRequests.get(contentId) === request) this.#focusRequests.delete(contentId);
		};
	};

	readonly isCovered = (contentId: string): boolean => this.#covered.has(contentId);

	readonly makeRoom = (contentId: string): void => {
		const placement = this.#registrationOf(contentId)?.placement ?? null;
		const small = this.#smallWindow();
		if (small === null || placement === null || placement.element.closest(RAISED) !== null) return;
		const place = drawn(placement.element);
		if (place === null || this.#shareBeside(place, placement, small) > 0) return;
		this.#stepAside((at) => this.#shareBeside(place, placement, at));
	};

	readonly standsAt = (contentId: string): WorkbenchWebPageStand | null =>
		this.#covered.get(contentId) ?? null;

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

	/** Takes the keyboard back from the page that has it, and from those that still wait for it. */
	readonly releaseKeys = (): void => {
		this.#focusRequests.clear();
		this.#port.focusWindow();
	};

	/** The window gives the keyboard to the Panel that shows the page. */
	readonly giveKeys = (contentId: string): void => {
		this.#handlersOf(contentId)?.onKeysGiven();
	};

	#handlersOf(contentId: string): WorkbenchWebPageSlotHandlers | null {
		return this.#registrationOf(contentId)?.handlers ?? null;
	}

	/** The Panel that shows the page, else one that holds it. */
	#registrationOf(contentId: string): Registration | null {
		let found: Registration | null = null;
		for (const registration of this.#registrations) {
			if (registration.contentId !== contentId) continue;
			if (found === null || registration.placement !== null) found = registration;
		}
		return found;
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
		// A hidden window draws no frame to wait for, and no picture of a page is needed in it.
		const visibilityChanged = (): void => this.#flush();
		this.#resizes = new ResizeObserver(schedule);
		for (const { placement } of this.#registrations) this.#observe(null, placement);
		this.#mutations = new MutationObserver(schedule);
		this.#mutations.observe(this.#document.body, {
			attributeFilter: [
				'class',
				'data-mode',
				'data-motion',
				'data-state',
				'hidden',
				'inert',
				'open',
				'style',
			],
			attributes: true,
			childList: true,
			subtree: true,
		});
		view?.addEventListener('resize', schedule);
		this.#document.addEventListener('scroll', schedule, true);
		this.#document.addEventListener('transitionend', schedule, true);
		this.#document.addEventListener('animationend', schedule, true);
		this.#document.addEventListener('visibilitychange', visibilityChanged);
		const stopDrags = runningPointerDrags(this.#document).subscribe(schedule);
		this.#stopFollowing = () => {
			view?.removeEventListener('resize', schedule);
			this.#document.removeEventListener('scroll', schedule, true);
			this.#document.removeEventListener('transitionend', schedule, true);
			this.#document.removeEventListener('animationend', schedule, true);
			this.#document.removeEventListener('visibilitychange', visibilityChanged);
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
		this.#noticeElements = [];
		this.#forgetNotices();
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
		const small = this.#smallWindow();
		const notices = this.#notices();
		for (const registration of this.#registrations) {
			const placement = registration.placement;
			if (placement === null || !placement.element.isConnected) continue;
			const { element } = placement;
			const picture = element.closest(`${SMALL_WINDOW}, ${MOVING_WINDOW}`) !== null;
			const box = picture ? drawnInSmallWindow(element) : drawn(element);
			if (box === null) continue;
			const place: Box = {
				bottom: Math.round(box.bottom),
				left: Math.round(box.left),
				right: Math.round(box.right),
				top: Math.round(box.top),
			};
			if (!picture) registration.laidOut = place;
			const floating = element.closest(RAISED);
			const besideSmall =
				picture || floating !== null ? null : this.#besideSmallWindow(place, placement, small);
			const beside = picture ? null : besideNotices(besideSmall ?? place, notices, besideSmall);
			shown.set(registration.contentId, {
				box: picture
					? (registration.laidOut ?? {
							...place,
							bottom: place.top + element.offsetHeight,
							right: place.left + element.offsetWidth,
						})
					: (beside ?? place),
				element,
				floating,
				picture,
				registration,
				stand: beside === null ? null : standOf(place, beside),
			});
		}
		const ordered = [...shown.values()].sort((left, right) => this.#compare(left, right));
		const dragging = runningPointerDrags(this.#document).runs();
		const layers = ordered.length === 0 ? [] : [...this.#layers(ordered), ...notices];
		const covered = new Map<string, WorkbenchWebPageStand | null>();
		const slots: WorkbenchWebPageSlot[] = ordered.map((each) => {
			const { box, element, floating, picture, registration, stand } = each;
			const isCovered =
				dragging ||
				picture ||
				registration.placement?.covered === true ||
				this.#coveredInWindow(each, layers);
			if (isCovered) covered.set(registration.contentId, stand);
			return {
				bounds: {
					height: box.bottom - box.top,
					width: box.right - box.left,
					x: box.left,
					y: box.top,
				},
				contentId: registration.contentId,
				cornerRadius: floating === null ? 0 : this.#cornerRadius(element, box, floating),
				covered: isCovered,
				picture: picture && this.#document.visibilityState === 'visible',
				popupHeaderHeight: popupHeaderHeight(registration.placement?.popupHeader ?? null),
			};
		});
		this.#port.layout(slots);
		this.#publishCovered(covered);
		this.#answerFocusRequests(shown, covered);
		// With no page left to show, every page hides, keeping running, and nothing is followed.
		if (this.#registrations.size === 0) this.#unfollow();
	}

	/** Picture-in-picture's box, while it stands still. */
	#smallWindow(): Box | null {
		const frame = this.#document.querySelector(SMALL_WINDOW);
		if (frame === null || frame.matches('[data-dragging], [data-motion], [data-resizing]')) {
			return null;
		}
		return drawn(frame);
	}

	/**
	 * What the window says in its corner, once it has stood there a moment, as layers over every page:
	 * a page that has no room to give is covered.
	 */
	#notices(): readonly Layer[] {
		const elements = [...this.#document.querySelectorAll(NOTICES)];
		for (const element of this.#noticeElements) {
			if (!elements.includes(element)) this.#resizes?.unobserve(element);
		}
		for (const element of elements) {
			if (!this.#noticeElements.includes(element)) this.#resizes?.observe(element);
		}
		this.#noticeElements = elements;
		const notices = elements.flatMap((element): Layer[] => {
			const box = drawn(element);
			return box === null ? [] : [{ beside: true, box, element }];
		});
		if (notices.length === 0) {
			this.#forgetNotices();
			return notices;
		}
		this.#noticesWait ??= setTimeout(() => {
			this.#noticesStand = true;
			this.#schedule();
		}, NOTICE_STANDS_MILLISECONDS);
		return this.#noticesStand ? notices : [];
	}

	#forgetNotices(): void {
		if (this.#noticesWait !== null) clearTimeout(this.#noticesWait);
		this.#noticesStand = false;
		this.#noticesWait = null;
	}

	/** Where a docked page shows beside picture-in-picture that stands over its place; else null. */
	#besideSmallWindow(
		place: Box,
		{ popupHeader }: WorkbenchWebPageSlotPlacement,
		small: Box | null,
	): Box | null {
		if (small === null || !overlaps(place, small)) return null;
		const beside = largestBeside(place, small, SMALL_WINDOW_GAP);
		// A popup's header is drawn at the top of the whole place, and the popup shows right below it.
		return beside !== null && popupHeaderHeight(popupHeader) > 0 && beside.top !== place.top
			? null
			: beside;
	}

	/** How much of a docked page's place it keeps in use with picture-in-picture at `small`: 1 is all. */
	#shareBeside(place: Box, placement: WorkbenchWebPageSlotPlacement, small: Box): number {
		if (!overlaps(place, small)) return 1;
		const beside = this.#besideSmallWindow(place, placement, small);
		return beside === null ? 0 : areaOf(beside) / areaOf(place);
	}

	/** Docked pages first, in the document's order, then the floating window's, then the Peek's. */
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
		if (floating === null) return 0;
		return floating.matches(PEEK) ? 2 : 1;
	}

	/**
	 * What the document draws over Panels: what it puts beside the application, read to a few levels
	 * since a menu's own box often holds nothing, and the window's own layers.
	 */
	#layers(shown: readonly Shown[]): readonly Layer[] {
		const { body } = this.#document;
		const roots = new Set<Element>();
		for (const { element } of shown) {
			let root: Element = element;
			while (root.parentElement !== null && root.parentElement !== body) root = root.parentElement;
			roots.add(root);
		}
		const layers: Layer[] = [];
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

	#coveredInWindow({ box, element, floating }: Shown, layers: readonly Layer[]): boolean {
		if (this.#clipped(element, box)) return true;
		for (const layer of layers) {
			if (!overlaps(layer.box, box)) continue;
			if (layer.element.contains(element) || element.contains(layer.element)) continue;
			// What the document puts beside the application shows over all of it, and a window's own layer
			// over every docked Area. Between the floating window and the Peek, the other one covers the page
			// only where it is itself on top: at a rounded corner of the page's frame, the dimmed layout is.
			if (layer.beside || floating === null) return true;
			const top = this.#topAt(
				(Math.max(layer.box.left, box.left) + Math.min(layer.box.right, box.right)) / 2,
				(Math.max(layer.box.top, box.top) + Math.min(layer.box.bottom, box.bottom)) / 2,
			);
			if (top === null || (layer.element.contains(top) && !floating.contains(top))) return true;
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

	/**
	 * How round the corners are of the frame in `floating` whose foot the page's place reaches into. A
	 * page is drawn over that frame, which cannot clip it, and rounds all its corners or none.
	 */
	#cornerRadius(element: Element, box: Box, floating: Element): number {
		const view = this.#document.defaultView;
		if (view === null) return 0;
		for (
			let ancestor = element.parentElement;
			ancestor !== null && floating.contains(ancestor);
			ancestor = ancestor.parentElement
		) {
			const style = view.getComputedStyle(ancestor);
			const border = Number.parseFloat(style.borderBottomWidth);
			const radius = Number.parseFloat(style.borderBottomLeftRadius) - border;
			if (style.overflowY === 'visible' || !(radius > 0)) continue;
			const frame = ancestor.getBoundingClientRect();
			const aside = Math.min(box.left - frame.left, frame.right - box.right) - border;
			const below = frame.bottom - box.bottom - border;
			return aside < radius && below < radius ? radius : 0;
		}
		return 0;
	}

	#publishCovered(covered: ReadonlyMap<string, WorkbenchWebPageStand | null>): void {
		const before = this.#covered;
		const same = ([contentId, stand]: readonly [string, WorkbenchWebPageStand | null]): boolean =>
			before.get(contentId) === stand;
		if (before.size === covered.size && [...covered].every(same)) return;
		this.#covered = covered;
		for (const listener of this.#coveredListeners) listener();
	}

	/**
	 * Gives the keyboard to each page asked for once it shows: unless it is covered, or the window's
	 * focus moved meanwhile into the page's own controls, or into a dialog or a menu. The floating
	 * window covers pages only in passing while it moves, so they wait until it stands.
	 */
	#answerFocusRequests(
		shown: ReadonlyMap<string, Shown>,
		covered: ReadonlyMap<string, unknown>,
	): void {
		if (this.#document.querySelector(MOVING_WINDOW) !== null) return;
		for (const [contentId, { keepIn }] of this.#focusRequests) {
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
