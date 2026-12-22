/** The modifier keys held during a drag, which a target reads to choose between moving and copying. */
export interface PointerDragModifiers {
	readonly altKey: boolean;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
}

/** A drag in progress, as its targets see it. The kind of its cargo reads what it carries. */
export interface PointerDrag {
	/** The text beside the pointer. */
	readonly label: string;
	/** The modifier keys held now. */
	readonly modifiers: PointerDragModifiers;
}

/** Where a drag is: the pointer, or where the drag's own image aims for a target that goes by it. */
export interface PointerDragPoint {
	readonly clientX: number;
	readonly clientY: number;
	/** The topmost element there, inside the target. */
	readonly element: Element;
}

/**
 * Whether a drop would land. `copy` is one that would copy what the drag carries, which its label
 * says; `shown` is one where the target shows what the drag carries under the pointer, which the
 * label then leaves to it. `forbidden` refuses a place this drag can never drop on, such as its own
 * Tab's place, where the pointer shows no-drop.
 */
export type PointerDropAnswer = boolean | 'copy' | 'forbidden' | 'shown';

/**
 * A place a drag can drop on. While a drag is over it, `over` runs on every frame, as the browser
 * repeats `dragover`, so a target that scrolls or expands beneath a still pointer follows the
 * change. Exactly one of `leave` and `drop` ends each stay; either clears what `over` showed, but a
 * `drop` that returns the move it started leaves that to a `leave` once the move settles, so what it
 * showed stays until the thing itself is there.
 */
export interface PointerDropTarget {
	/**
	 * Whether a drag that shows its own image finds the target by where that image aims rather than by
	 * the pointer, as a Panel takes a dragged Panel on the side its card lies over.
	 */
	readonly byImage?: boolean;
	/**
	 * Whether the target takes what `drag` carries at all. One that does not lets the drag through to
	 * the registered element around it, as a terminal that takes only paths lets a dragged Panel
	 * content through to its Panel. Absent, the target takes every drag and refuses with `over`.
	 */
	takes?(drag: PointerDrag): boolean;
	/** Whether a drop at `point` would land; the target shows where it would. */
	over(drag: PointerDrag, point: PointerDragPoint): PointerDropAnswer;
	/**
	 * The drag left the target, was cancelled, or was released where `over` refused it, or the move its
	 * drop returned settled.
	 */
	leave(drag: PointerDrag): void;
	/** The drag was released at `point`, which `over` accepted. */
	drop(drag: PointerDrag, point: PointerDragPoint): Promise<unknown> | void;
}
