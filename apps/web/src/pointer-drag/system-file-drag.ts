import { attachCargo, PointerDragKind } from './pointer-drag-cargo';
import type {
	PointerDrag,
	PointerDragModifiers,
	PointerDragPoint,
	PointerDropTarget,
} from './pointer-drag-types';
import { pointerDragModifiers } from './pointerDragModifiers';

/** Files and folders dragged in from outside Orchbee. */
interface SystemFileDrag {
	/**
	 * What the drag carries; null until it drops, as the browser shows it to no page before. A drop
	 * reads it at once: the browser takes it back when the event ends.
	 */
	transfer: DataTransfer | null;
}

/** The kind of a drag that brings files in from outside Orchbee. */
export const SYSTEM_FILE_DRAG = new PointerDragKind<Readonly<SystemFileDrag>>();

/**
 * A drag unheard for so long is gone. The browser repeats `dragover` while a drag rests, and an
 * element that went from under the drag hears the `dragleave` its target should have.
 */
const SILENT_MILLISECONDS = 1000;

/** A drag's own record, which its target sees as a `PointerDrag`. */
class ActiveSystemDrag implements PointerDrag {
	readonly label = '';
	modifiers: PointerDragModifiers;

	constructor(modifiers: PointerDragModifiers) {
		this.modifiers = modifiers;
	}
}

/** A drag's stay over one target. */
interface SystemDragStay {
	/** Where the target last accepted the drag; null while it refuses. */
	accepted: PointerDragPoint | null;
	clientX: number;
	clientY: number;
	readonly drag: ActiveSystemDrag;
	readonly files: SystemFileDrag;
	frame: number;
	/** When the browser last reported the drag. */
	heard: number;
}

function carriesFiles(event: DragEvent): boolean {
	return event.dataTransfer?.types.includes('Files') === true;
}

/**
 * Lets files dragged in from outside Orchbee drop on `element` through `target` until the returned
 * function runs. The target hears such a drag as it hears a pointer drag, on every frame, with
 * `SYSTEM_FILE_DRAG` as its kind. The system draws it, so it has no label, and says that a drop
 * copies wherever the target accepts one.
 */
export function registerSystemFileDropTarget(
	element: HTMLElement,
	target: PointerDropTarget,
): () => void {
	const { ownerDocument } = element;
	const view = ownerDocument.defaultView;
	if (view === null) return () => undefined;
	let stay: SystemDragStay | null = null;

	/** Ends the stay without telling the target. */
	const end = (): SystemDragStay | null => {
		const ended = stay;
		stay = null;
		if (ended !== null) view.cancelAnimationFrame(ended.frame);
		return ended;
	};
	const leave = () => {
		const left = end();
		if (left !== null) target.leave(left.drag);
	};
	/** Lets the target hear the drag where it last was, or leaves it once something else is there. */
	const follow = (current: SystemDragStay) => {
		const { clientX, clientY } = current;
		const under = ownerDocument.elementFromPoint(clientX, clientY);
		if (under === null || !element.contains(under)) {
			leave();
			return;
		}
		const point = { clientX, clientY, element: under };
		current.accepted = target.over(current.drag, point) === false ? null : point;
	};
	const tick = () => {
		const current = stay;
		if (current === null) return;
		current.frame = view.requestAnimationFrame(tick);
		if (view.performance.now() - current.heard > SILENT_MILLISECONDS) leave();
		else follow(current);
	};
	const enter = (event: DragEvent): SystemDragStay => {
		const drag = new ActiveSystemDrag(pointerDragModifiers(event));
		const files: SystemFileDrag = { transfer: null };
		attachCargo(SYSTEM_FILE_DRAG.carry(files, drag.label), drag);
		return {
			accepted: null,
			clientX: event.clientX,
			clientY: event.clientY,
			drag,
			files,
			frame: view.requestAnimationFrame(tick),
			heard: view.performance.now(),
		};
	};
	/** The stay a drag event is part of, after the target heard the drag where the event says. */
	const hear = (event: DragEvent): SystemDragStay => {
		const current = stay ?? enter(event);
		stay = current;
		current.clientX = event.clientX;
		current.clientY = event.clientY;
		current.drag.modifiers = pointerDragModifiers(event);
		current.heard = view.performance.now();
		follow(current);
		return current;
	};
	const onDragOver = (event: DragEvent) => {
		if (!carriesFiles(event) || hear(event).accepted === null) return;
		event.preventDefault();
		if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
	};
	const onDrop = (event: DragEvent) => {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		const { accepted, drag, files } = hear(event);
		if (accepted === null) {
			leave();
			return;
		}
		end();
		files.transfer = event.dataTransfer;
		target.drop(drag, accepted);
	};
	const onDragLeave = (event: DragEvent) => {
		const { relatedTarget } = event;
		if (!(relatedTarget instanceof view.Node) || !element.contains(relatedTarget)) leave();
	};
	element.addEventListener('dragenter', onDragOver);
	element.addEventListener('dragover', onDragOver);
	element.addEventListener('dragleave', onDragLeave);
	element.addEventListener('drop', onDrop);
	return () => {
		element.removeEventListener('dragenter', onDragOver);
		element.removeEventListener('dragover', onDragOver);
		element.removeEventListener('dragleave', onDragLeave);
		element.removeEventListener('drop', onDrop);
		end();
	};
}
