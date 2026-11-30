import { FILE_DRAG, type FileDrag } from '../../file-drag';
import type { PointerDrag, PointerDropTarget } from '../../pointer-drag';

/**
 * The file overlay's frame as a drop target, as VS Code's editor area takes files: a drag of the
 * Workspace's files opens them, and one of folders alone has nothing to open.
 */
export function fileOverlayFrameDrop(
	workspaceId: string,
	open: (files: FileDrag) => void,
): PointerDropTarget {
	const read = (drag: PointerDrag): FileDrag | null => {
		const files = FILE_DRAG.read(drag);
		return files !== undefined && files.workspaceId === workspaceId && files.files.length > 0
			? files
			: null;
	};
	return {
		drop: (drag) => {
			const files = read(drag);
			if (files !== null) open(files);
		},
		leave: () => undefined,
		over: (drag) => read(drag) !== null,
	};
}
