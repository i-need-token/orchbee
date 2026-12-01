import type {
	FileOverlayChanges,
	FileOverlayCommandSource,
	FileOverlayFrameDrop,
	FileOverlayStore,
} from '../../file-overlay';
import type { VirtualTreeMenuGroup } from '../../virtual-tree';

/** The tab a command of the list names, and what it acts on besides that tab. */
export interface OpenEditorsTarget {
	/** The other tabs selected in the list, which the command acts on too. */
	readonly others?: readonly string[] | undefined;
	readonly tabId: string;
	/** Whether the command acts on the tabs selected with the named one in the tab row. */
	readonly withSelected?: boolean | undefined;
}

/** The shown Workspace's file tabs, and the window's commands on them. */
export interface OpenEditorsHost {
	/**
	 * Source Control's changes, which tell where the Workspace's files are and what a list of them holds;
	 * null while nothing does.
	 */
	readonly changes: FileOverlayChanges | null;
	readonly close: (target: OpenEditorsTarget, source: FileOverlayCommandSource) => void;
	readonly closeAll: () => void;
	/** What the tabs do with files dropped among them; null where there is none. */
	readonly frameDrop: FileOverlayFrameDrop | null;
	/** What names a target to a tab's Action that its keys run while the list has them. */
	readonly keyInput: (target: OpenEditorsTarget) => unknown;
	/** The keys that run the rows' own commands now. */
	readonly keys: { readonly close: string | undefined; readonly unpin: string | undefined };
	/** The menu of the first tab named, which acts on the others named with it. */
	readonly menu: (tabIds: readonly string[]) => readonly VirtualTreeMenuGroup[];
	readonly newUntitledFile: () => void;
	/** Shows a tab: with the keys in its content, and for good rather than as the preview. */
	readonly open: (
		tabId: string,
		how: { readonly focus: boolean; readonly pinned: boolean },
	) => void;
	readonly saveAll: () => void;
	readonly state: FileOverlayStore['state'];
	readonly unpin: (target: OpenEditorsTarget, source: FileOverlayCommandSource) => void;
}
