/** How far the notices stand above their place at the bottom of the window. */
const LIFT = '--ob-comp-workbench-notice-lift';

/**
 * Where the Workbench's notices stand: at the bottom end of the window, but above the controls at the
 * bottom of a Panel that they would cover there, as a conversation's input box with its button to
 * send. They follow as those controls grow or their Panel does.
 */
export class WorkbenchNoticePlace {
	readonly #controls = new Set<HTMLElement>();
	#lift = 0;
	#notices: HTMLElement | null = null;
	readonly #sizes: ResizeObserver | null =
		typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.#place()) : null;

	/** Takes the element that holds the notices, as its ref. */
	readonly attach = (notices: HTMLElement | null): (() => void) | undefined => {
		if (notices === null) return undefined;
		this.#lift = 0;
		this.#notices = notices;
		this.#sizes?.observe(notices);
		return () => {
			this.#sizes?.unobserve(notices);
			this.#notices = null;
		};
	};

	/** Keeps the notices clear of `controls` until the returned function is called. */
	readonly keepClear = (controls: HTMLElement): (() => void) => {
		// The bottom of what holds them moves the controls without a change of their own size.
		const holder = controls.parentElement;
		const sized = holder === null ? [controls] : [controls, holder];
		this.#controls.add(controls);
		for (const element of sized) this.#sizes?.observe(element);
		return () => {
			this.#controls.delete(controls);
			for (const element of sized) this.#sizes?.unobserve(element);
			// Observed anew, the notices take their place once the page is laid out without the controls.
			if (this.#notices === null) return;
			this.#sizes?.unobserve(this.#notices);
			this.#sizes?.observe(this.#notices);
		};
	};

	#place(): void {
		const notices = this.#notices;
		const area = notices?.offsetParent?.getBoundingClientRect();
		if (notices === null || area === undefined) return;
		const box = notices.getBoundingClientRect();
		// Where they stand without a lift.
		const bottom = box.bottom + this.#lift;
		const top = box.top + this.#lift;
		let lift = 0;
		for (const controls of this.#controls) {
			if (!controls.checkVisibility({ visibilityProperty: true })) continue;
			const room = controls.getBoundingClientRect();
			// Controls that stand at the top of more room than they need end with the last of them.
			const end = controls.lastElementChild?.getBoundingClientRect().bottom ?? room.bottom;
			const covered =
				room.left < box.right && room.right > box.left && room.top < bottom && end > top;
			if (covered) lift = Math.max(lift, area.bottom - room.top);
		}
		// Above tall controls they stay in the window, as far from its top as from its bottom.
		lift = Math.max(0, Math.round(Math.min(lift, top - area.top - (area.bottom - bottom))));
		if (lift === this.#lift) return;
		this.#lift = lift;
		notices.style.setProperty(LIFT, `${String(lift)}px`);
	}
}
