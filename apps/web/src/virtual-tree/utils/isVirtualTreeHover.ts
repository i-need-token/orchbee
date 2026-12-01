/** Whether `target` is in the card a tree shows a row's hover in, outside the tree's own element. */
export function isVirtualTreeHover(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest('[data-slot="hover-card"]') !== null;
}
