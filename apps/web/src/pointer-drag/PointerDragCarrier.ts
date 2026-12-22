import { refuseDragCursor } from '@orchbee/ui/components';

import { attachCargo, type PointerDragCargo } from './pointer-drag-cargo';
import type {
	PointerDrag,
	PointerDragModifiers,
	PointerDragPoint,
	PointerDropAnswer,
	PointerDropTarget,
} from './pointer-drag-types';
import { dropTargetOver } from './pointer-drop-targets';
import styles from './components/pointer-drag-label/PointerDragLabel.module.css';
import { pointerDragModifiers } from './pointerDragModifiers';
import { runningPointerDrags } from './runningPointerDrags';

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

/** Where a drag that shows its own image aims while the pointer is at a place; null for nowhere. */
type PointerDragAim = (
	pointer: Pick<PointerDragPoint, 'clientX' | 'clientY'>,
) => PointerDragPoint | null;

interface PointerDragCarrierOptions {
	/** Present for a drag whose own image finds the targets that go by one. */
	readonly aim?: PointerDragAim;
	readonly cargo: PointerDragCargo;
	/**
	 * Where the label shows, unless the target there shows what the drag carries: beside the pointer
	 * wherever it is, only where a drop would land, or nowhere, for a drag that shows its own image.
	 */
	readonly label: 'always' | 'over-targets' | 'never';
	readonly ownerDocument: Document;
	/** The pointer's event as the drag starts. */
	readonly pointer: MouseEvent;
}

/**
 * What a drag carries, under a pointer its source follows: the label beside the pointer, and the drop
 * target there, found through `elementFromPoint`, which hears the drag whenever `follow` runs. Where
 * the drag's own image aims finds it instead while nothing under the pointer takes the drag, or what
 * does goes by the image. Either `drop`, once what it started settles, or `cancel` ends it; until then
 * the drag counts among `runningPointerDrags`.
 */
export class PointerDragCarrier {
	/** Where the target the drag is over last accepted it; null while it refuses. */
	private accepted: PointerDragPoint | null = null;
	/** What the target the drag is over last answered. */
	private answer: PointerDropAnswer = false;
	/** Where the drag's own image aims, while it shows one. */
	private aim: PointerDragAim | null;
	private clientX = 0;
	private clientY = 0;
	private readonly drag: ActivePointerDrag;
	/** Ends the drag's count among the running ones. */
	private readonly endRun: () => void;
	private readonly label: HTMLElement;
	/** Where the label shows, as the options start it. */
	private labelPlacement: PointerDragCarrierOptions['label'];
	private readonly options: PointerDragCarrierOptions;
	/** The place the drag was over as it last followed the pointer. */
	private place: Element | null = null;
	/** Where the drag was as it last followed the pointer. */
	private point: PointerDragPoint | null = null;
	private target: PointerDropTarget | null = null;

	public constructor(options: PointerDragCarrierOptions) {
		const { cargo, ownerDocument, pointer } = options;
		this.options = options;
		this.aim = options.aim ?? null;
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

	/** Whether a drop where the drag is would land. */
	public get accepts(): boolean {
		return this.accepted !== null;
	}

	/** Whether the target the drag is over shows what the drag carries, in place of its label. */
	public get shown(): boolean {
		return this.answer === 'shown';
	}

	/**
	 * Where the drag was as it last followed the pointer: there, or where its own image aims; null off
	 * the window.
	 */
	public get spot(): PointerDragPoint | null {
		return this.point;
	}

	/** Takes the pointer's place and the keys held, which the target hears as `follow` next runs. */
	public move(pointer: MouseEvent): void {
		this.clientX = pointer.clientX;
		this.clientY = pointer.clientY;
		this.drag.modifiers = pointerDragModifiers(pointer);
		this.label.style.setProperty('--ob-comp-pointer-drag-label-inline-start', `${this.clientX}px`);
		this.label.style.setProperty('--ob-comp-pointer-drag-label-block-start', `${this.clientY}px`);
	}

	/**
	 * Shows the label beside the pointer from now on, for a drag whose source drew its own image until
	 * now and no longer does, so every target goes by the pointer.
	 */
	public showLabel(): void {
		this.aim = null;
		this.labelPlacement = 'always';
		if (!this.label.isConnected) this.options.ownerDocument.body.append(this.label);
		this.label.hidden = false;
	}

	/** Takes the keys held, which the target there hears at once. Returns what `follow` returns. */
	public hold(keys: KeyboardEvent): boolean {
		this.drag.modifiers = pointerDragModifiers(keys);
		return this.follow();
	}

	/**
	 * Finds the target where the drag is and lets it hear the drag. Returns whether the place the drag
	 * was over as it last followed the pointer left the window since, as an Area another window closed
	 * does: what the drag aimed at is gone, so a source that runs the drag to its end cancels it then,
	 * as Escape does, rather than dropping it on whatever took that place.
	 */
	public follow(): boolean {
		const left = this.place !== null && !this.place.isConnected;
		const { place, point, target } = this.find();
		this.place = place;
		this.point = point;
		if (this.target !== null && this.target !== target) this.leave();
		let answer: PointerDropAnswer = false;
		if (point !== null && target !== null) {
			this.target = target;
			answer = target.over(this.drag, point);
			this.accepted = answer === false || answer === 'forbidden' ? null : point;
		}
		this.answer = answer;
		refuseDragCursor(this.options.ownerDocument, answer === 'forbidden');
		this.label.toggleAttribute(COPY_ATTRIBUTE, answer === 'copy');
		this.label.hidden =
			this.labelPlacement === 'never' ||
			answer === 'shown' ||
			(this.labelPlacement === 'over-targets' && this.accepted === null);
		return left;
	}

	/**
	 * Ends the drag with a drop on the target it is over, where that last accepted it. The promise
	 * settles once the move the drop started does, until which that target shows where it lands; at
	 * once for a drop that started none.
	 */
	public async drop(): Promise<void> {
		const { accepted, drag, target } = this;
		this.label.remove();
		if (target === null || accepted === null) {
			this.endRun();
			this.leave();
			return;
		}
		this.target = null;
		this.accepted = null;
		const move = target.drop(drag, accepted);
		if (move === undefined) {
			this.endRun();
			return;
		}
		try {
			await move;
		} catch {
			// Who started the move says why it failed; what the target showed goes either way.
		}
		this.endRun();
		target.leave(drag);
	}

	/** Ends the drag without a drop. */
	public cancel(): void {
		this.label.remove();
		this.endRun();
		this.leave();
	}

	/**
	 * Where the drag is, with the place and the target there: under the pointer, or where its own image
	 * aims while nothing under the pointer takes it or what does goes by the image.
	 */
	private find(): {
		readonly place: Element | null;
		readonly point: PointerDragPoint | null;
		readonly target: PointerDropTarget | null;
	} {
		const { clientX, clientY } = this;
		const element = this.options.ownerDocument.elementFromPoint(clientX, clientY);
		const under = element === null ? null : dropTargetOver(element, this.drag);
		const byPointer = under !== null && under.target !== null && under.target.byImage !== true;
		const aimed = byPointer ? null : (this.aim?.({ clientX, clientY }) ?? null);
		if (aimed !== null) return { ...dropTargetOver(aimed.element, this.drag), point: aimed };
		if (element === null || under === null) return { place: null, point: null, target: null };
		return { ...under, point: { clientX, clientY, element } };
	}

	private leave(): void {
		const { target } = this;
		this.target = null;
		this.accepted = null;
		refuseDragCursor(this.options.ownerDocument, false);
		target?.leave(this.drag);
	}
}
