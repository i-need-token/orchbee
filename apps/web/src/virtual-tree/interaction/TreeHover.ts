import type * as React from 'react';

import type { VirtualTreeRow } from '../model/virtual-tree-types';

/** What has a hover: an element that says its text, or a row that shows a card. */
export interface TreeHoverTarget<K, T> {
	/** The element the text shows below, or the row's, which the card shows beside. */
	readonly element: Element;
	readonly kind: 'card' | 'text';
	readonly row: VirtualTreeRow<K, T>;
}

/** The tree's hover as it shows, kept while it goes. */
export interface TreeHoverView<K, T> {
	readonly content: React.ReactNode;
	readonly open: boolean;
	/** How far across the window the pointer was as it showed; null when the keyboard asked for it. */
	readonly pointerX: number | null;
	readonly target: TreeHoverTarget<K, T>;
}

interface TreeHoverOptions<K, T> {
	/** What a target shows now; null for nothing. */
	readonly contentOf: (target: TreeHoverTarget<K, T>) => React.ReactNode;
	/** How long the pointer rests on a target before its hover shows, in milliseconds. */
	readonly delay: number;
}

/** How long VS Code keeps a hover after the pointer has left what it is of, in milliseconds. */
const LEAVE_DELAY = 200;

function isSameTarget<K, T>(
	one: TreeHoverTarget<K, T> | null,
	other: TreeHoverTarget<K, T> | null,
): boolean {
	if (one === null || other === null) return one === other;
	return one.element === other.element && one.row.key === other.row.key;
}

/**
 * The one hover of a tree, as VS Code's hovers show over its lists: once the pointer has rested on a
 * target for the delay, and for 200 ms after it left, or while it is on a card it moved to meanwhile.
 * While a card shows, the next row's shows at once. A hover that was dismissed stays away until the
 * pointer has been elsewhere; one the keyboard asked for stays until it is dismissed.
 */
export class TreeHover<K, T> {
	private readonly contentOf: TreeHoverOptions<K, T>['contentOf'];
	private readonly delay: number;
	private readonly listeners = new Set<() => void>();
	/** What the pointer is on; the pointer may stay there after its hover was dismissed. */
	private over: TreeHoverTarget<K, T> | null = null;
	/** Whether the pointer is on the hover's card, which may say so before the tree says it left. */
	private onCard = false;
	private pointerX = 0;
	private showTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	private hideTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	private view: TreeHoverView<K, T> | null = null;

	constructor({ contentOf, delay }: TreeHoverOptions<K, T>) {
		this.contentOf = contentOf;
		this.delay = delay;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	readonly getSnapshot = (): TreeHoverView<K, T> | null => this.view;

	/** What the hover that shows or waits to show is of; null while there is none. */
	get target(): TreeHoverTarget<K, T> | null {
		return this.view?.open === true ? this.view.target : this.over;
	}

	/** The pointer is on `target`, `x` across the window; null for nothing with a hover. */
	pointerOn(target: TreeHoverTarget<K, T> | null, x: number): void {
		this.pointerX = x;
		if (isSameTarget(this.over, target)) return;
		this.over = target;
		clearTimeout(this.showTimer);
		const shown = this.view?.open === true ? this.view : null;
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
		clearTimeout(this.hideTimer);
		this.hideSoon();
	};

	/** Shows the hover of `target`, for the keyboard. */
	showFor(target: TreeHoverTarget<K, T>): void {
		clearTimeout(this.showTimer);
		this.show(target, null);
	}

	/** Hides the hover, and keeps it away while the pointer stays where it is. */
	readonly dismiss = (): void => {
		clearTimeout(this.showTimer);
		this.hide();
	};

	/** Hides the hover, as what it is of went from under the pointer. */
	forget(): void {
		this.over = null;
		this.dismiss();
	}

	private show(target: TreeHoverTarget<K, T>, pointerX: number | null): void {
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

	private setView(view: TreeHoverView<K, T>): void {
		this.view = view;
		for (const listener of this.listeners) listener();
	}
}
