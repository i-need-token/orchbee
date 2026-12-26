import type {
	FloatingFrameBox,
	FloatingFrameMode,
	FloatingFrameModeEvent,
	FloatingFramePipPlace,
	FloatingFramePipPosition,
	FloatingFramePipSize,
} from '../../floating-frame';

/**
 * The frame that lies over the shown Workspace's layout: its floating window, or the file overlay's
 * own pop-up where Workspaces have no Areas.
 */
export interface WorkbenchFloatingFrame {
	readonly dispatch: (event: FloatingFrameModeEvent) => void;
	/** How the frame shows now. */
	readonly getMode: () => FloatingFrameMode;
	/** Hears that how the frame shows may have changed. */
	readonly subscribe: (listener: () => void) => () => void;
}

/**
 * Where that frame lays itself out: picture-in-picture the same for every Workspace, the open frame
 * where its own Workspace left it.
 */
export interface WorkbenchFloatingFrameLayout extends FloatingFramePipPlace {
	/** Whether the keys are in the layout beside the open frame, which shows quieter meanwhile. */
	readonly inactive: boolean;
	/**
	 * Keeps where a move or a resize left the shown Workspace's open frame, or null as a double click
	 * on a side or corner puts it back where a frame first stands.
	 */
	readonly keepOpen: (box: FloatingFrameBox | null) => void;
	/** Keeps where a drag left picture-in-picture. */
	readonly movePip: (position: FloatingFramePipPosition) => void;
	/**
	 * Where a move or a resize left the shown Workspace's open frame, else where one last left any
	 * Workspace's; null opens it where a frame first stands.
	 */
	readonly openBox: FloatingFrameBox | null;
	/** The box picture-in-picture last left to make room for what it lay over, from which it glides. */
	readonly pipGlideFrom: FloatingFrameBox | null;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resizePip: (position: FloatingFramePipPosition, size: FloatingFramePipSize) => void;
	/**
	 * Whether the File Bar shows over the terminal area rather than docked, where it lies over the
	 * frame, open or shrunk, wherever they meet.
	 */
	readonly underFileBar: boolean;
}
