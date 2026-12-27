import type * as React from 'react';

/** What has a hover: an element that says its text, or a row that shows a card. */
export interface ListHoverTarget {
	/** The element the text shows below, or the row's, which the card shows beside. */
	readonly element: Element;
	/** What names the row, since a list may show another row in the same element later. */
	readonly key: unknown;
	readonly kind: 'card' | 'text';
}

/** The list's hover as it shows, kept while it goes. */
export interface ListHoverView<Target extends ListHoverTarget> {
	readonly content: React.ReactNode;
	readonly open: boolean;
	/** How far across the window the pointer was as it showed; null when the keyboard asked for it. */
	readonly pointerX: number | null;
	readonly target: Target;
}

interface ListHoverOptions<Target extends ListHoverTarget> {
	/** What a target shows now; null for nothing. */
	readonly contentOf: (target: Target) => React.ReactNode;
	/** How long the pointer rests on a target before its hover shows, in milliseconds. */
	readonly delay: number;
}

/** How long VS Code keeps a hover after the pointer has left what it is of, in milliseconds. */
const LEAVE_DELAY = 200;

/**
 * How long the pointer rests on its way to a card before it is taken to have stayed where it is, in
 * milliseconds: longer than a slow hand pauses, shorter than a person waits for the next card.
 */
const WAY_DELAY = 150;

function isSameTarget(one: ListHoverTarget | null, other: ListHoverTarget | null): boolean {
	if (one === null || other === null) return one === other;
	return one.element === other.element && one.key === other.key;
}

/**
 * The one hover of a list, as VS Code's hovers show over its lists: once the pointer has rested on a
 * target for the delay, and for 200 ms after it left, or while it is on a card it moved to meanwhile.
 * While a card shows, the next row's shows at once, unless the pointer only crosses that row on its
 * way to the card. A hover that was dismissed stays away until the pointer has been elsewhere; one
 * the keyboard asked for stays until it is dismissed.
 */
export class ListHover<Target extends ListHoverTarget> {
	private readonly contentOf: ListHoverOptions<Target>['contentOf'];
	private readonly delay: number;
	private readonly listeners = new Set<() => void>();
	/** What the pointer is on; the pointer may stay there after its hover was dismissed. */
	private over: Target | null = null;
	/** Whether the pointer is on the hover's card, which may say so before the list says it left. */
	private onCard = false;
	/** Whether the pointer is on its way to the card, which then does not go to what it is on. */
	private onWay = false;
	private pointerX = 0;
	private showTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	private hideTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	private view: ListHoverView<Target> | null = null;

	constructor({ contentOf, delay }: ListHoverOptions<Target>) {
		this.contentOf = contentOf;
		this.delay = delay;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	readonly getSnapshot = (): ListHoverView<Target> | null => this.view;

	/** What the hover that shows or waits to show is of; null while there is none. */
	get target(): Target | null {
		return this.view?.open === true ? this.view.target : this.over;
	}

	/**
	 * The pointer is on `target`, `x` across the window; null for nothing with a hover. While it heads
	 * for the card that shows, what it crosses leaves the card where it is until the pointer rests.
	 */
	pointerOn(target: Target | null, x: number, headsForCard = false): void {
		this.pointerX = x;
		const shown = this.view?.open === true ? this.view : null;
		const onWay =
			headsForCard && shown?.target.kind === 'card' && !isSameTarget(shown.target, target);
		if (!onWay && !this.onWay && isSameTarget(this.over, target)) return;
		this.over = target;
		this.onWay = onWay;
		clearTimeout(this.showTimer);
		if (onWay) {
			clearTimeout(this.hideTimer);
			this.showTimer = setTimeout(() => this.pointerOn(target, this.pointerX), WAY_DELAY);
			return;
		}
		if (target !== null && shown !== null) {
			if (isSameTarget(shown.target, target)) {
				clearTimeout(this.hideTimer);
				return;
			}
			if (shown.pointerX !== null && shown.target.kind === 'card' && target.kind === 'card') {
				this.show(target, x);
				return;
			}
		}
		this.hideSoon();
		if (target === null) return;
		this.showTimer = setTimeout(() => this.show(target, this.pointerX), this.delay);
	}

	/** The pointer came onto the hover's card, or left it. */
	readonly pointerInside = (inside: boolean): void => {
		this.onCard = inside;
		if (inside) this.stopWaiting();
		clearTimeout(this.hideTimer);
		this.hideSoon();
	};

	/** Shows the hover of `target`, for the keyboard. */
	showFor(target: Target): void {
		clearTimeout(this.showTimer);
		this.show(target, null);
	}

	/** Hides the hover, and keeps it away while the pointer stays where it is. */
	readonly dismiss = (): void => {
		this.stopWaiting();
		this.hide();
	};

	/** Hides the hover, as what it is of went from under the pointer. */
	forget(): void {
		this.over = null;
		this.dismiss();
	}

	/** Nothing the pointer rests on or crossed shows its hover any more by itself. */
	private stopWaiting(): void {
		this.onWay = false;
		clearTimeout(this.showTimer);
	}

	private show(target: Target, pointerX: number | null): void {
		clearTimeout(this.hideTimer);
		const content = this.contentOf(target);
		if (content === null || content === '') this.dismiss();
		else this.setView({ content, open: true, pointerX, target });
	}

	private readonly hide = (): void => {
		clearTimeout(this.hideTimer);
		this.onCard = false;
		if (this.view?.open === true) this.setView({ ...this.view, open: false });
	};

	private hideSoon(): void {
		if (this.onCard || this.view?.open !== true || this.view.pointerX === null) return;
		clearTimeout(this.hideTimer);
		this.hideTimer = setTimeout(this.hide, LEAVE_DELAY);
	}

	private setView(view: ListHoverView<Target>): void {
		this.view = view;
		for (const listener of this.listeners) listener();
	}
}
