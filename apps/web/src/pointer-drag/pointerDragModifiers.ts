import type { PointerDragModifiers } from './pointer-drag-types';

/** The modifier keys an event carries. */
export function pointerDragModifiers(event: KeyboardEvent | MouseEvent): PointerDragModifiers {
	return {
		altKey: event.altKey,
		ctrlKey: event.ctrlKey,
		metaKey: event.metaKey,
		shiftKey: event.shiftKey,
	};
}
