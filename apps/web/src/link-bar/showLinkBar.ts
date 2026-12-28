import { projectedTerminalMessages as messages, type IntlShape } from '@orchbee/i18n';

import styles from './LinkBar.module.css';

/** What a link names, which the words of its bar go by. */
export type LinkBarKind = 'email' | 'file' | 'web';

/** The way a web address opens besides the main one, which its bar has second. */
export interface LinkBarOtherWay {
	readonly kind: 'orchbee' | 'system-browser';
	/** The name of the one machine that reaches the address, so that this way cannot; else null. */
	readonly onlyOn: string | null;
	readonly open: () => void;
}

interface LinkBarOptions {
	/** The piece of the link that was chosen, which the bar stands above, by its edges in the window. */
	readonly anchor: { readonly bottom: number; readonly left: number; readonly top: number };
	/** Copies what the link names; false where it could not, which the caller tells the person. */
	readonly copy: () => Promise<boolean>;
	/** Ends the bar, as by a press elsewhere, which then still goes on. */
	readonly dismiss: (press: PointerEvent | null) => void;
	/**
	 * Gives the keys back as the bar goes, where its first item takes them as it shows; null where
	 * they stay where they are.
	 */
	readonly giveKeysBack: (() => void) | null;
	readonly intl: IntlShape;
	readonly kind: LinkBarKind;
	/**
	 * The link's element, whose own click ends the bar again; null for a link that has none, as a
	 * terminal's, whose bar any press beside it and any scrolling end.
	 */
	readonly link: HTMLElement | null;
	/** The key that has a click open the link at once; null where there is none, as under a finger. */
	readonly modifier: '⌘' | 'Ctrl' | null;
	/** Ends the bar and opens the link the main way; null for what nothing opens, as a folder. */
	readonly open: (() => void) | null;
	/** The other way, whose `open` ends the bar too; null for a link with one way. */
	readonly otherWay: LinkBarOtherWay | null;
	/** What the link shows in, which the bar stands in too, for the keys and the styles it has there. */
	readonly root: HTMLElement;
	/** Aborted once the bar has ended. */
	readonly signal: AbortSignal;
}

/** How long the bar says that it copied before it goes, in ms. */
const COPIED_MILLISECONDS = 800;
/** Keys that do nothing alone, as those a person holds for the click that opens a link at once. */
const HELD_KEYS: ReadonlySet<string> = new Set([
	'Alt',
	'AltGraph',
	'CapsLock',
	'Control',
	'Meta',
	'Shift',
]);

const OPEN = {
	email: messages.linkOpenEmail,
	file: messages.linkOpenFile,
	web: messages.linkOpenUrl,
} as const;
const COPY = {
	email: messages.linkCopyEmail,
	file: messages.linkCopyPath,
	web: messages.linkCopy,
} as const;

/** Where an item's keys lead to, from the item at `index` of `count`; null for another key. */
function nextItem({ key, shiftKey }: KeyboardEvent, index: number, count: number): number | null {
	switch (key) {
		case 'ArrowDown':
		case 'ArrowRight':
			return (index + 1) % count;
		case 'ArrowLeft':
		case 'ArrowUp':
			return (index + count - 1) % count;
		case 'End':
			return count - 1;
		case 'Home':
			return 0;
		case 'Tab':
			return (index + (shiftKey ? count - 1 : 1)) % count;
		default:
			return null;
	}
}

/**
 * Shows the small bar a chosen link has above it, as Warp's terminal does: what opens it, the way a
 * click with `Ctrl`/`Cmd` held does, the other way for a web address where the window has two, and
 * what copies it, which says so for a moment before the bar goes. It moves nothing in the window, and
 * goes with a press beside it, a key typed elsewhere, scrolling and a change of size, as what it
 * stands at moves then.
 */
export function showLinkBar({
	anchor,
	copy,
	dismiss,
	giveKeysBack,
	intl,
	kind,
	link,
	modifier,
	open,
	otherWay,
	root,
	signal,
}: LinkBarOptions): void {
	const { ownerDocument: document } = root;
	const { defaultView: view } = document;
	if (view === null || !root.isConnected) {
		dismiss(null);
		return;
	}
	const span = (className: string | undefined, text: string): HTMLSpanElement => {
		const element = document.createElement('span');
		element.className = className ?? '';
		element.textContent = text;
		return element;
	};
	const bar = document.createElement('div');
	bar.popover = 'manual';
	bar.className = styles['bar'] ?? '';
	bar.dataset['slot'] = 'link-bar';
	bar.setAttribute('aria-label', intl.formatMessage(messages.linkActions));
	bar.setAttribute('role', 'toolbar');
	const items: HTMLButtonElement[] = [];
	const add = (
		words: Node | string,
		detail: string | null,
		run: (() => void) | null,
	): HTMLButtonElement => {
		const item = document.createElement('button');
		item.type = 'button';
		// The keys go from item to item by the bar's own, and a press leaves them where they are.
		item.tabIndex = -1;
		item.addEventListener('mousedown', (event) => event.preventDefault());
		item.className = styles['action'] ?? '';
		item.append(words);
		if (detail !== null) item.append(span(styles['detail'], detail));
		if (run === null) item.setAttribute('aria-disabled', 'true');
		else {
			item.addEventListener('click', (event) => {
				event.stopPropagation();
				run();
			});
		}
		items.push(item);
		bar.append(item);
		return item;
	};

	if (open !== null) {
		add(
			intl.formatMessage(OPEN[kind]),
			modifier === null ? null : intl.formatMessage(messages.linkShortcut, { modifier }),
			open,
		);
	}
	if (otherWay !== null) {
		const { onlyOn } = otherWay;
		add(
			intl.formatMessage(
				otherWay.kind === 'orchbee' ? messages.linkOpenInOrchbee : messages.linkOpenInSystemBrowser,
			),
			onlyOn === null ? null : intl.formatMessage(messages.linkOnlyOn, { machine: onlyOn }),
			onlyOn === null ? otherWay.open : null,
		);
	}
	const copyWords = intl.formatMessage(COPY[kind]);
	const copiedWords = intl.formatMessage(messages.linkCopied);
	const shown = span(undefined, copyWords);
	// What the item says before or after, out of sight, so that it is as wide for either.
	const room = span(styles['room'], copiedWords);
	const words = document.createElement('span');
	words.className = styles['words'] ?? '';
	words.append(shown, room);
	const status = span(styles['status'], '');
	status.setAttribute('role', 'status');
	let copying = false;
	const copies = add(words, null, () => {
		if (copying) return;
		copying = true;
		void copy().then((copied) => {
			if (signal.aborted) return;
			if (!copied) {
				dismiss(null);
				return;
			}
			shown.textContent = copiedWords;
			room.textContent = copyWords;
			status.textContent = copiedWords;
			setTimeout(() => dismiss(null), COPIED_MILLISECONDS);
		});
	});
	// Its name stays as its words change, so that a screen reader says that it copied once.
	copies.setAttribute('aria-label', copyWords);
	bar.append(status);

	const pressed = (event: PointerEvent): void => {
		const path = event.composedPath();
		if (path.includes(bar)) return;
		if (event.button === 0 && link !== null && path.includes(link)) return;
		dismiss(event.type === 'pointerdown' ? event : null);
	};
	document.addEventListener('pointerdown', pressed, { capture: true, signal });
	// A press on the link that went on past it, as one that selects text.
	document.addEventListener('pointerup', pressed, { capture: true, signal });
	view.addEventListener(
		'keydown',
		(event) => {
			if (event.composedPath().includes(bar) || event.isComposing || HELD_KEYS.has(event.key)) {
				return;
			}
			// Escape only closes the bar; any other key does what it would without one.
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
			}
			dismiss(null);
		},
		{ capture: true, signal },
	);
	bar.addEventListener('keydown', (event) => {
		const { altKey, ctrlKey, key, metaKey, repeat } = event;
		const index = items.findIndex((item) => item === document.activeElement);
		const held = altKey || ctrlKey || metaKey;
		const next = held ? null : nextItem(event, index, items.length);
		if (next !== null) items[next]?.focus({ preventScroll: true });
		else if (key === 'Escape') dismiss(null);
		// One that is still down from choosing the link chooses nothing here.
		else if (key !== 'Enter') return;
		else if (!repeat) items[index]?.click();
		event.preventDefault();
		event.stopPropagation();
	});
	bar.addEventListener(
		'focusout',
		({ relatedTarget }) => {
			if (relatedTarget instanceof Node && !bar.contains(relatedTarget)) dismiss(null);
		},
		{ signal },
	);
	const stood = link?.getBoundingClientRect();
	/** Whether the link no longer stands where it was chosen, which one without an element never tells. */
	const moved = (): boolean => {
		const stands = link?.getBoundingClientRect();
		return (
			stood === undefined ||
			stands === undefined ||
			Math.abs(stands.left - stood.left) >= 1 ||
			Math.abs(stands.top - stood.top) >= 1
		);
	};
	view.addEventListener(
		'scroll',
		() => {
			if (moved()) dismiss(null);
		},
		{ capture: true, signal },
	);
	view.addEventListener('resize', () => dismiss(null), { signal });
	// A press in a web page of the window, which keeps its events, or a way out of the window.
	view.addEventListener('blur', () => dismiss(null), { signal });
	const { clientHeight, clientWidth } = root;
	const observer = new ResizeObserver(() => {
		const resized = root.clientWidth !== clientWidth || root.clientHeight !== clientHeight;
		if (resized || (link !== null && moved())) dismiss(null);
	});
	observer.observe(root);
	// What the link stands in takes it along as it grows or folds, as a list does above the link's row.
	let around = link?.parentElement ?? null;
	while (around !== null && around !== root) {
		observer.observe(around);
		around = around.parentElement;
	}
	signal.addEventListener(
		'abort',
		() => {
			observer.disconnect();
			if (bar.contains(document.activeElement)) giveKeysBack?.();
			bar.remove();
		},
		{ once: true },
	);

	// Over everything in the window, whatever cuts off or covers what the bar stands in.
	root.append(bar);
	bar.showPopover();
	if (bar.scrollWidth > bar.clientWidth) bar.setAttribute('aria-orientation', 'vertical');
	const { height, width } = bar.getBoundingClientRect();
	const { left: start, right: end } = root.getBoundingClientRect();
	const within = width <= end - start;
	const least = within ? Math.max(0, start) : 0;
	const most = (within ? Math.min(view.innerWidth, end) : view.innerWidth) - width;
	const above = anchor.top - height;
	const top = above >= 0 ? above : Math.min(anchor.bottom, view.innerHeight - height);
	bar.style.left = `${Math.max(least, Math.min(anchor.left, most))}px`;
	bar.style.top = `${Math.max(0, top)}px`;
	if (giveKeysBack !== null) items[0]?.focus({ preventScroll: true });
}
