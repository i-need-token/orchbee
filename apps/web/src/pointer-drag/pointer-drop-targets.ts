import type { PointerDrag, PointerDropTarget } from './pointer-drag-types';

/** Marks an element that a drag can drop on, so the element under the pointer finds it. */
const DROP_TARGET_ATTRIBUTE = 'data-pointer-drop-target';
const DROP_TARGET_SELECTOR = `[${DROP_TARGET_ATTRIBUTE}]`;

const targets = new WeakMap<Element, PointerDropTarget>();

/** What an element under a drag holds for it. */
interface DropTargetHit {
	/**
	 * The place the drag is over: the element of the target that takes the drag, else the innermost
	 * registered element there, whatever it takes; null off every registered element.
	 */
	readonly place: Element | null;
	/** The target there that takes the drag, if any. */
	readonly target: PointerDropTarget | null;
}

/**
 * Lets drags drop on `element` through `target` until the returned function runs. The innermost
 * registered element under the pointer whose target takes the drag takes it.
 */
export function registerPointerDropTarget(element: Element, target: PointerDropTarget): () => void {
	targets.set(element, target);
	element.setAttribute(DROP_TARGET_ATTRIBUTE, '');
	return () => {
		if (targets.get(element) !== target) return;
		targets.delete(element);
		element.removeAttribute(DROP_TARGET_ATTRIBUTE);
	};
}

/**
 * The drop target that takes `drag` over `element`, the topmost element where the drag is, and the
 * place there.
 */
export function dropTargetOver(element: Element, drag: PointerDrag): DropTargetHit {
	const innermost = element.closest(DROP_TARGET_SELECTOR);
	for (
		let candidate = innermost;
		candidate !== null;
		candidate = candidate.parentElement?.closest(DROP_TARGET_SELECTOR) ?? null
	) {
		const target = targets.get(candidate);
		if (target !== undefined && target.takes?.(drag) !== false) {
			return { place: candidate, target };
		}
	}
	return { place: innermost, target: null };
}
