import { useLayoutEffect, useState, type RefObject } from 'react';

const NONE: ReadonlySet<string> = new Set();

function sameSet(one: ReadonlySet<string>, other: ReadonlySet<string>): boolean {
	return one.size === other.size && [...one].every((value) => other.has(value));
}

/**
 * The controls of the bar that go into its "More" menu so that the rest fit on one line: the first in
 * `collapse` first, as many as the bar's width asks. A hidden copy of the bar's buttons gives each
 * control's width, with `data-control` naming the control and `data-more` the "More" button; the
 * bar's own children marked `data-fixed`, which never go into the menu, take their room first.
 * `layout` names what changes the buttons' widths, such as their labels.
 */
export function useControlFit(
	bar: RefObject<HTMLElement | null>,
	measure: RefObject<HTMLElement | null>,
	collapse: readonly string[],
	layout: string,
): ReadonlySet<string> {
	const [hidden, setHidden] = useState<ReadonlySet<string>>(NONE);
	const order = collapse.join('\n');
	useLayoutEffect(() => {
		const element = bar.current;
		const copy = measure.current;
		if (element === null || copy === null) return undefined;
		const fit = (): void => {
			const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 0;
			const widths = new Map<string, number>();
			let used = 0;
			for (const control of copy.querySelectorAll<HTMLElement>('[data-control]')) {
				const width = control.getBoundingClientRect().width + gap;
				widths.set(control.dataset['control'] ?? '', width);
				used += width;
			}
			for (const fixed of element.querySelectorAll<HTMLElement>(':scope > [data-fixed]')) {
				used += fixed.getBoundingClientRect().width + gap;
			}
			const more = (copy.querySelector('[data-more]')?.getBoundingClientRect().width ?? 0) + gap;
			// The last button needs no gap after it.
			const room = element.clientWidth + gap;
			const next = new Set<string>();
			for (const id of order === '' ? [] : order.split('\n')) {
				if (used + (next.size === 0 ? 0 : more) <= room) break;
				next.add(id);
				used -= widths.get(id) ?? 0;
			}
			setHidden((current) => (sameSet(current, next) ? current : next));
		};
		const observer = new ResizeObserver(fit);
		observer.observe(element);
		fit();
		return () => observer.disconnect();
	}, [bar, layout, measure, order]);
	return hidden;
}
