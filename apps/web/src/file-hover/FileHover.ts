import type { FileLinkLines, FileLook } from './file-look';

/** A link to a file that the pointer or the keys rest on. */
export interface FileHoverLink {
	/** Its edges in the window's pixels. */
	readonly box: {
		readonly bottom: number;
		readonly left: number;
		readonly right: number;
		readonly top: number;
	};
	/** What rests on it. */
	readonly by: 'keys' | 'pointer';
	/** What it stands in, which takes it along as it scrolls. */
	readonly inside: Element;
	/** Names what a look into it shows, so that a link left for its card and reached again keeps it. */
	readonly key: string;
	/** Opens the file as the link does. */
	readonly open: () => void;
	/** How far across the window the pointer is; null where the keys are on the link. */
	readonly pointerX: number | null;
}

/** A link to a file as what shows it tells of it, whose file it names as the link writes it. */
export interface FileLinkHover extends Omit<FileHoverLink, 'key'> {
	/** The lines the link names; null for none. */
	readonly lines: FileLinkLines | null;
	readonly path: string;
}

/**
 * Looks into the file a link names and hands what it found to `show`, again once it knows more, and
 * never where there is nothing to see. It ends once the signal aborts.
 */
export type FileLooker = (show: (look: FileLook) => void, signal: AbortSignal) => Promise<void>;

/** The card as it shows, kept while it goes. */
export interface FileHoverView {
	readonly link: FileHoverLink;
	readonly look: FileLook;
	readonly open: boolean;
}

/** A link that is rested on or whose card shows, with what was seen of its file so far. */
interface FileLooking {
	/** Whether it has been rested on for long enough. */
	due: boolean;
	readonly link: FileHoverLink;
	look: FileLook | null;
	readonly stop: AbortController;
}

/** How long a link is rested on before its card shows, in ms. */
const SHOW_MS = 350;
/** How long before its file is read, so that a pointer on its way elsewhere reads nothing, in ms. */
const READ_MS = 150;
/** How long both take for the next link, while a card shows or just did, in ms. */
const NEXT_MS = 60;
/** How long after a card went the next link still counts as such, in ms. */
const RECENT_MS = 300;
/** How long a card stays once the pointer left its link, for the way onto the card, in ms. */
const LEAVE_MS = 200;
/** How long what a card showed is kept after it, past the end of its fade, in ms. */
const FADE_MS = 300;

/** What a person opened over the window, which a card nobody asked for does not stand beside. */
const ASKED_FOR =
	'[data-slot="link-bar"], [data-slot="selection-bar"]:not([data-away]), [role="menu"]';
/** The card, whose own presses do not end it. */
const CARD = '[data-slot="file-hover"]';
/** Keys that do nothing alone, as the one a person holds for the click that opens a link at once. */
const HELD_KEYS: ReadonlySet<string> = new Set([
	'Alt',
	'AltGraph',
	'CapsLock',
	'Control',
	'Meta',
	'Shift',
]);

function isSameLink(one: FileHoverLink, other: FileHoverLink): boolean {
	const { bottom, top } = other.box;
	return one.key === other.key && one.box.bottom === bottom && one.box.top === top;
}

/**
 * The window's one card that looks into a file. It shows once the pointer or the keys rested on a
 * link to a file for a moment and something was seen of the file, and at once for the next link right
 * after. It stays while the pointer is on the link or on the card, and goes with any press, key, wheel
 * or scrolling of what the link stands in, and as the window is left or changes its size; it then
 * stays away until the link is reached again. A link the pointer only passes is not looked into, a
 * look ends with the rest it was for, and nothing that was read outlives its card.
 */
export class FileHover {
	/** When a card last went by itself, by the page's clock. */
	#closedAt = Number.NEGATIVE_INFINITY;
	#forgetTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	#hideTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	readonly #listeners = new Set<() => void>();
	#onCard = false;
	/** The link whose card shows. */
	#shown: FileLooking | null = null;
	/** The link rested on; a press or a key ends that, though the pointer stays where it is. */
	#stay: { readonly looking: FileLooking } | null = null;
	#view: FileHoverView | null = null;
	/** Aborted once nothing is rested on or shows, for what the window tells meanwhile. */
	#watch: AbortController | null = null;
	readonly #window: Window;

	constructor(view: Window) {
		this.#window = view;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly getSnapshot = (): FileHoverView | null => this.#view;

	/** The pointer or the keys came onto `link`. Call what this returns once they are off it. */
	rest(link: FileHoverLink, looker: FileLooker): () => void {
		this.#stopWaiting();
		const shown = this.#shown;
		const again = shown !== null && isSameLink(shown.link, link);
		const stay = { looking: again ? shown : this.#look(link, looker) };
		this.#stay = stay;
		if (again) clearTimeout(this.#hideTimer);
		this.#listen();
		return () => {
			if (this.#stay !== stay) return;
			this.#stopWaiting();
			// The keys' card stays with them, wherever the pointer goes.
			if (stay.looking === this.#shown && stay.looking.link.by === link.by) {
				if (link.by === 'keys') this.#hide();
				else if (!this.#onCard) this.#hideSoon();
			}
			this.#settle();
		};
	}

	/** The pointer came onto the card, or left it. */
	readonly pointerInside = (inside: boolean): void => {
		this.#onCard = inside;
		if (this.#shown?.link.by !== 'pointer' || this.#stay?.looking === this.#shown) return;
		if (inside) {
			clearTimeout(this.#hideTimer);
			this.#stopWaiting();
		} else {
			this.#hideSoon();
		}
	};

	/** The person pressed the card, which opens the file. */
	readonly open = (): void => {
		const link = this.#shown?.link;
		this.end();
		link?.open();
	};

	/** The card is done with; a link that waits for its own goes on waiting. */
	readonly dismiss = (): void => {
		if (this.#stay?.looking === this.#shown) this.#stay = null;
		this.#hide();
		this.#settle();
	};

	/** Nothing shows, or waits to show, until a link is reached again. */
	readonly end = (): void => {
		this.#stopWaiting();
		this.#hide();
		this.#closedAt = Number.NEGATIVE_INFINITY;
		this.#settle();
	};

	#look(link: FileHoverLink, looker: FileLooker): FileLooking {
		const soon =
			this.#shown !== null || this.#window.performance.now() - this.#closedAt < RECENT_MS;
		const looking: FileLooking = { due: false, link, look: null, stop: new AbortController() };
		const { signal } = looking.stop;
		const after = (delay: number, run: () => void): void => {
			const timer = setTimeout(run, delay);
			signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
		};
		after(soon ? NEXT_MS : READ_MS, () => {
			looker((look) => {
				if (signal.aborted) return;
				looking.look = look;
				this.#show(looking);
			}, signal).catch(() => {
				// A file that cannot be looked into shows nothing, as a link without a file does.
			});
		});
		after(soon ? NEXT_MS : SHOW_MS, () => {
			looking.due = true;
			this.#show(looking);
		});
		return looking;
	}

	#show(looking: FileLooking): void {
		const { due, link, look } = looking;
		if (!due || look === null) return;
		if (looking !== this.#shown) {
			if (!link.inside.isConnected || this.#window.document.querySelector(ASKED_FOR) !== null) {
				this.end();
				return;
			}
			this.#shown?.stop.abort();
			this.#shown = looking;
			this.#onCard = false;
			clearTimeout(this.#hideTimer);
		}
		clearTimeout(this.#forgetTimer);
		this.#setView({ link, look, open: true });
	}

	/** Nothing is rested on: what waited to show goes, and a card that shows stays for now. */
	#stopWaiting(): void {
		const looking = this.#stay?.looking;
		this.#stay = null;
		if (looking !== undefined && looking !== this.#shown) looking.stop.abort();
	}

	#hideSoon(): void {
		clearTimeout(this.#hideTimer);
		this.#hideTimer = setTimeout(() => {
			this.#hide();
			this.#settle();
		}, LEAVE_MS);
	}

	#hide(): void {
		clearTimeout(this.#hideTimer);
		if (this.#shown === null) return;
		this.#shown.stop.abort();
		this.#shown = null;
		this.#onCard = false;
		this.#closedAt = this.#window.performance.now();
		if (this.#view === null) return;
		this.#setView({ ...this.#view, open: false });
		// It fades with what it showed, which then is let go of.
		this.#forgetTimer = setTimeout(() => this.#setView(null), FADE_MS);
	}

	#setView(view: FileHoverView | null): void {
		this.#view = view;
		for (const listener of this.#listeners) listener();
	}

	/** Has whatever moves the link or gives the person something else to look at end the card. */
	#listen(): void {
		if (this.#watch !== null) return;
		this.#watch = new AbortController();
		const { signal } = this.#watch;
		const view = this.#window;
		const early = { capture: true, signal };
		view.addEventListener(
			'pointerdown',
			({ target }) => {
				if (!(target instanceof Element) || target.closest(CARD) === null) this.end();
			},
			early,
		);
		view.addEventListener('keydown', this.#onKeyDown, early);
		view.addEventListener('wheel', this.end, { ...early, passive: true });
		view.addEventListener(
			'scroll',
			({ target }) => {
				const inside = this.#stay?.looking.link.inside ?? this.#shown?.link.inside;
				if (target instanceof Node && inside !== undefined && target.contains(inside)) this.end();
			},
			early,
		);
		view.addEventListener('resize', this.end, { signal });
		view.addEventListener('blur', this.end, { signal });
	}

	readonly #onKeyDown = (event: KeyboardEvent): void => {
		if (HELD_KEYS.has(event.key)) return;
		if (this.#shown?.link.by === 'keys') {
			// Tab goes on to the next link, whose card then shows at once.
			if (event.key === 'Tab') return;
			// Escape puts away the card the keys brought, and does nothing else.
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
			}
		}
		this.end();
	};

	/** Stops listening to the window once nothing shows or waits to. */
	#settle(): void {
		if (this.#stay !== null || this.#shown !== null) return;
		this.#watch?.abort();
		this.#watch = null;
	}
}
