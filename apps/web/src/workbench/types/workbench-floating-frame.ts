import type {
	FloatingFrameBox,
	FloatingFrameInsets,
	FloatingFrameMode,
	FloatingFrameModeEvent,
	FloatingFramePipPlace,
	FloatingFramePipPosition,
	FloatingFramePipSize,
} from '../../floating-frame';
import type { PointerDropTarget } from '../../pointer-drag';

/**
 * The frame that lies over the shown Workspace's layout: its floating window, or the file overlay's
 * own pop-up where Workspaces have no Areas.
 */
export interface WorkbenchFloatingFrame {
	readonly dispatch: (event: FloatingFrameModeEvent) => void;
	/** How the frame shows now. */
	readonly getMode: () => FloatingFrameMode;
}

/** Where that frame lays itself out, which the frame of every Workspace shares. */
export interface WorkbenchFloatingFrameLayout extends FloatingFramePipPlace {
	/** Keeps where a drag left picture-in-picture. */
	readonly movePip: (position: FloatingFramePipPosition) => void;
	/** Where a resize left the open frame; null opens it inside the terminal area. */
	readonly openInsets: FloatingFrameInsets | null;
	/** The box picture-in-picture last left to make room for what it lay over, from which it glides. */
	readonly pipGlideFrom: FloatingFrameBox | null;
	/** Keeps where a resize left the open frame, or null as a double click on a side puts it back. */
	readonly resizeOpen: (insets: FloatingFrameInsets | null) => void;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resizePip: (position: FloatingFramePipPosition, size: FloatingFramePipSize) => void;
	/**
	 * Takes drops on the scrim, which covers the current terminal, as a drop on that terminal; null
	 * where nothing drops there.
	 */
	readonly scrimDrop: PointerDropTarget | null;
	/**
	 * Whether the File Bar shows over the terminal area rather than docked, where it covers the
	 * frame; showing it there shrinks the frame, so it covers picture-in-picture where they meet.
	 */
	readonly underFileBar: boolean;
}
