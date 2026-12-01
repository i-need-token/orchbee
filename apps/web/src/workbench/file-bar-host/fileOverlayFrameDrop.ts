import { FILE_DRAG, type FileDrag } from '../../file-drag';
import type { FileOverlayFrameDrop } from '../../file-overlay';
import { SYSTEM_FILE_DRAG, type PointerDrag } from '../../pointer-drag';

interface FileOverlayFrameDropOptions {
	/**
	 * Opens files dragged from the Workspace's views, before the tab with the id `before`, or last for
	 * null; absent, wherever new tabs go.
	 */
	readonly open: (files: FileDrag, before: string | null | undefined) => void;
	/**
	 * Opens files dragged in from outside Orchbee, which it reads while the drop's event runs; null
	 * where the Workspace is on a machine that does not hold them.
	 */
	readonly openArriving:
		| ((transfer: DataTransfer, before: string | null | undefined) => void)
		| null;
	readonly workspaceId: string;
}

/**
 * The file overlay's frame as a drop target, as VS Code's editor area takes files: a drag of the
 * Workspace's files opens them, and one of folders alone has nothing to open. Of files dragged in from
 * outside Orchbee, only the drop tells which are folders.
 */
export function fileOverlayFrameDrop({
	open,
	openArriving,
	workspaceId,
}: FileOverlayFrameDropOptions): FileOverlayFrameDrop {
	const read = (drag: PointerDrag): FileDrag | null => {
		const files = FILE_DRAG.read(drag);
		return files !== undefined && files.workspaceId === workspaceId && files.files.length > 0
			? files
			: null;
	};
	return {
		accepts: (drag) =>
			read(drag) !== null || (openArriving !== null && SYSTEM_FILE_DRAG.read(drag) !== undefined),
		open: (drag, before) => {
			const files = read(drag);
			if (files !== null) open(files, before);
			const transfer = SYSTEM_FILE_DRAG.read(drag)?.transfer;
			if (transfer) openArriving?.(transfer, before);
		},
	};
}
