import { refuseDragCursor } from '@orchbee/ui/components';

import { attachCargo, type PointerDragCargo } from './pointer-drag-cargo';
import type {
	PointerDrag,
	PointerDragModifiers,
	PointerDragPoint,
	PointerDropTarget,
} from './pointer-drag-types';
import { dropTargetAt } from './pointer-drop-targets';
import styles from './PointerDragLabel.module.css';
import { pointerDragModifiers } from './pointerDragModifiers';
import { runningPointerDrags } from './runningPointerDrags';

/** How far right of and below the pointer the label sits, as VS Code places its drag image. */
const LABEL_OFFSET = 10;

/** On the label while a drop where the pointer is would copy. */
const COPY_ATTRIBUTE = 'data-copy';

/** A drag's own record, which its targets see as a `PointerDrag`. */
class ActivePointerDrag implements PointerDrag {
	readonly label: string;
	modifiers: PointerDragModifiers;

	constructor(label: string, modifiers: PointerDragModifiers) {
		this.label = label;
		this.modifiers = modifiers;
	}
}

interface PointerDragCarrierOptions {
	readonly cargo: PointerDragCargo;
	/**
	 * Where the label shows: beside the pointer wherever it is, only where a drop would land, or
	 * nowhere, for a drag that shows its own image.
	 */
	readonly label: 'always' | 'over-targets' | 'never';
	readonly ownerDocument: Document;
	/** The pointer's event as the drag starts. */
	readonly pointer: MouseEvent;
}

/**
 * What a drag carries, under a pointer its source follows: the label beside the pointer, and the drop
 * target there, found through `elementFromPoint`, which hears the drag whenever `follow` runs. Either
 * `drop` or `cancel` ends it; until then the drag counts among `runningPointerDrags`.
 */
export class PointerDragCarrier {
	/** Where the target under the pointer last accepted the drag; null while it refuses. */
	private accepted: PointerDragPoint | null = null;
	private clientX = 0;
	private clientY = 0;
	private readonly drag: ActivePointerDrag;
	/** Ends the drag's count among the running ones. */
	private readonly endRun: () => void;
	private readonly label: HTMLElement;
	/** Where the label shows, as the options start it. */
	private labelPlacement: PointerDragCarrierOptions['label'];
	private readonly options: PointerDragCarrierOptions;
	/** The place the pointer was over as the drag last followed it. */
	private place: Element | null = null;
	private target: PointerDropTarget | null = null;

	public constructor(options: PointerDragCarrierOptions) {
		const { cargo, ownerDocument, pointer } = options;
		this.options = options;
		this.labelPlacement = options.label;
		this.drag = new ActivePointerDrag(cargo.label, pointerDragModifiers(pointer));
		attachCargo(cargo, this.drag);
		this.label = ownerDocument.createElement('div');
		this.label.className = styles['label'] ?? '';
		this.label.setAttribute('aria-hidden', 'true');
		this.label.textContent = cargo.label;
		this.move(pointer);
		if (options.label !== 'never') ownerDocument.body.append(this.label);
		this.endRun = runningPointerDrags(ownerDocument).hold();
		this.follow();
	}

	/** Whether a drop where the pointer is would land. */
	public get accepts(): boolean {
		return this.accepted !== null;
	}

	/** Takes the pointer's place and the keys held, which the target hears as `follow` next runs. */
	public move(pointer: MouseEvent): void {
		this.clientX = pointer.clientX;
		this.clientY = pointer.clientY;
		this.drag.modifiers = pointerDragModifiers(pointer);
		this.label.style.setProperty(
			'--ob-comp-pointer-drag-label-inline-start',
			`${this.clientX + LABEL_OFFSET}px`,
		);
		this.label.style.setProperty(
			'--ob-comp-pointer-drag-label-block-start',
			`${this.clientY + LABEL_OFFSET}px`,
		);
	}

	/**
	 * Shows the label beside the pointer from now on, for a drag whose source drew its own image until
	 * now and no longer does.
	 */
	public showLabel(): void {
		this.labelPlacement = 'always';
		if (!this.label.isConnected) this.options.ownerDocument.body.append(this.label);
		this.label.hidden = false;
	}

	/**
	 * Takes the keys held, which the target under the pointer hears at once. Returns what `follow`
	 * returns.
	 */
	public hold(keys: KeyboardEvent): boolean {
		this.drag.modifiers = pointerDragModifiers(keys);
		return this.follow();
	}

	/**
	 * Finds the target under the pointer and lets it hear the drag. Returns whether the place the
	 * pointer was over as the drag last followed it left the window since, as an Area another window
	 * closed does: what the drag aimed at is gone, so a source that runs the drag to its end cancels it
	 * then, as Escape does, rather than dropping it on whatever took that place.
	 */
	public follow(): boolean {
		const left = this.place !== null && !this.place.isConnected;
		const hit = dropTargetAt(this.options.ownerDocument, this.clientX, this.clientY, this.drag);
		this.place = hit?.place ?? null;
		const target = hit?.target ?? null;
		if (this.target !== null && this.target !== target) this.leave();
		let answer: boolean | 'copy' | 'forbidden' = false;
		if (hit !== null && target !== null) {
			this.target = target;
			const point = { clientX: this.clientX, clientY: this.clientY, element: hit.element };
			answer = target.over(this.drag, point);
			this.accepted = answer === false || answer === 'forbidden' ? null : point;
		}
		refuseDragCursor(this.options.ownerDocument, answer === 'forbidden');
		this.label.toggleAttribute(COPY_ATTRIBUTE, answer === 'copy');
		this.label.hidden =
			this.labelPlacement === 'never' ||
			(this.labelPlacement === 'over-targets' && this.accepted === null);
		return left;
	}

	/** Ends the drag with a drop on the target under the pointer, where it last accepted one. */
	public drop(): void {
		const { accepted, target } = this;
		this.label.remove();
		this.endRun();
		if (target === null || accepted === null) {
			this.leave();
			return;
		}
		this.target = null;
		this.accepted = null;
		target.drop(this.drag, accepted);
	}

	/** Ends the drag without a drop. */
	public cancel(): void {
		this.label.remove();
		this.endRun();
		this.leave();
	}

	private leave(): void {
		const { target } = this;
		this.target = null;
		this.accepted = null;
		refuseDragCursor(this.options.ownerDocument, false);
		target?.leave(this.drag);
	}
}
