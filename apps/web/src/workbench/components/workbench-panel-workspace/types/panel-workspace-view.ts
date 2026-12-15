import type { ActionInvocationSource, ActionRuntime, ActionScope } from '@orchbee/actions';

import type { TerminalCloseImpact } from '../../../model/terminal-close-impact';
import type { WorkbenchAgentStatusView } from '../../../utils/formatWorkbenchAgentStatus';
import type { WorkbenchTerminalBellEffect } from '../../../model/WorkbenchTerminalBellEffectCoordinator';
import type { WorkbenchTerminalPathDrops } from '../../../file-bar-host/WorkbenchTerminalPathDrops';
import type { WorkbenchTerminalSelections } from '../../../file-bar-host/WorkbenchTerminalSelections';
import type {
	WorkbenchPanelTerminalFileLinks,
	WorkbenchTerminalNotifications,
} from '../../../types/workbench-terminal-surface';
import type { WorkbenchMachineMarks } from '../../../types/workbench-other-machines';
import type { WorkbenchPanelFileAttach } from '../../../types/workbench-panel-file';
import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../../../types/workbench-action-menu';
import type {
	WorkbenchContentMoveMenu,
	WorkbenchContentMoveMenuTarget,
} from '../../../model/WorkbenchContentMoveMenu';
import type { WorkbenchContentMoveScene } from '../../../model/readWorkbenchContentMoveScene';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import type { WorkbenchContentMoveMessages } from '../utils/buildWorkbenchContentMoveGroups';
import type { WorkbenchChildTerminalCreation } from '../../../types/workbench-child-terminal-creation';
import type {
	PanelFileContent,
	PanelLayoutNode,
	PanelSplitDirection,
	PanelWorkspaceState,
	TabPanelWorkspace,
} from '../model/panel-workspace-state';
import type { PanelVisualSelectionSession } from '../model/panel-visual-selection';
import type {
	KeyboardEvent as ReactKeyboardEvent,
	PointerEvent as ReactPointerEvent,
	RefObject,
} from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

export interface PanelDropTarget {
	readonly direction: PanelSplitDirection;
	readonly panelId: string;
}

export interface PanelDragGhost {
	readonly blockStart: number;
	readonly height: number;
	readonly inlineStart: number;
	readonly mountSnapshot: (host: HTMLDivElement | null) => void;
	readonly scale: number;
	readonly sourceHeight: number;
	readonly sourceWidth: number;
	readonly width: number;
}

export interface PanelWorkspaceMessages {
	readonly cancel: string;
	readonly rename: string;
	readonly childPresentationsLabel: string;
	readonly close: string;
	readonly closeLastPanel: string;
	readonly closeTab: (tab: string) => string;
	readonly closeTitle: string;
	/** A child item's close button in the bottom bar. */
	readonly closeChildTerminal: (name: string) => string;
	/** The child terminal drawer's ×, which collapses the drawer and leaves the child running. */
	readonly collapseChildTerminal: string;
	readonly closeWarning: (impact: TerminalCloseImpact) => string;
	readonly maximize: string;
	readonly more: string;
	readonly restore: string;
	/** The Panel menu's and the terminal right-click menu's New child terminal. */
	readonly newChildTerminal: string;
	/** The row after it that opens every launch profile and Agent to start one in a child terminal. */
	readonly startInNewChildTerminal: string;
	/** A Panel's content tabs, the close button of one, and the button that lists all its contents. */
	readonly contentsLabel: string;
	readonly closeContent: (name: string) => string;
	/** A file content's menu row that shows its file in the File Bar's Explorer. */
	readonly revealContentInFileBar: string;
	readonly contentsOverflow: (count: number) => string;
	readonly contentsOverflowLabel: (count: number) => string;
	/** The bottom bar's +N item and what it is named. */
	readonly overflow: (count: number) => string;
	readonly overflowLabel: (count: number) => string;
	readonly splitBelow: string;
	readonly splitRight: string;
	/** A content's Move to list: its submenu, the keyboard menu's name and the list's rows. */
	readonly contentMove: string;
	readonly contentMoveAction: string;
	readonly contentMoveRows: WorkbenchContentMoveMessages;
	/** The Panel menu's Float Panel, why a floating window's only Panel has none, and New terminal. */
	readonly floatPanel: string;
	readonly panelAlreadyFloating: string;
	readonly newContentTerminal: string;
	/** What a dragged content's release over a Panel does, which the place it would take shows. */
	readonly contentDrop: WorkbenchPanelContentDropMessages;
	readonly visualSelectionFocusLabel: string;
	readonly visualSelectionFocusTarget: (label: string) => string;
	readonly visualSelectionSwapLabel: string;
	readonly visualSelectionSwapTarget: (label: string) => string;
}

/** A dragged content's or whole Panel's release over a Panel, by where it would go. */
export interface WorkbenchPanelContentDropMessages {
	/** Joining the Panel of that name. */
	readonly join: (name: string) => string;
	readonly reorder: string;
	readonly splitAbove: string;
	readonly splitBelow: string;
	readonly splitLeft: string;
	readonly splitRight: string;
}

type WorkbenchTerminalMenuEntry = WorkbenchActionMenuChoice | WorkbenchActionMenuEntry;

/** Builds the menu of the Sidebar row that stands for a terminal of the active Tab. */
export type WorkbenchTerminalMenuBuilder = (
	target: WorkbenchTerminalMenuTarget,
) => readonly WorkbenchTerminalMenuEntry[];

/** Closes one child terminal of a Panel, asking first when it runs something. */
export type WorkbenchChildTerminalClose = (
	target: Pick<
		WorkbenchTerminalMenuTarget,
		'panelId' | 'presentationId' | 'tabId' | 'terminalContextId'
	> & { readonly main: false },
) => void;

/** The terminal a bottom bar item stands for, whose Sidebar row's menu the item opens. */
export interface WorkbenchTerminalMenuTarget {
	readonly panelId: string;
	readonly presentationId: TerminalPresentationId;
	/** Whether it is the Panel's main terminal. */
	readonly primary: boolean;
	readonly tabId: string;
	readonly terminalContextId: string;
	/** Its name by the Tab's terminal-title function. */
	readonly title: string;
}

/** A close question as the TUI composes it: the terminal it shows, its Tab, and what it ends. */
export interface PendingPanelClose {
	/** The Panel is its Tab's last, so the Tab closes with it. */
	readonly dissolvesTab: boolean;
	readonly impact: TerminalCloseImpact;
	readonly panelId: string;
	readonly tabTitle: string;
	/** What closes: each of the Panel's contents in tab order, by its id and name. */
	readonly targets: readonly { readonly id: string; readonly name: string }[];
}

/** A divider whose position every Client shares: nothing leaves this Client until it is released. */
export interface SharedSplitResize {
	/** Settles once this Client's layout holds what happened. */
	readonly commit: (splitId: string, leadingWeight: number) => Promise<void>;
	/** The smallest share either side can hold, out of 100. */
	readonly minimumChildPercent: number;
}

/**
 * The window's content moves: its keyboard Move to menu, where a content of an Area can go, the
 * place a drag drops on to float what it carries, and the Tabs and Workspaces a drag shows on its way.
 */
export interface WorkbenchContentMoves {
	readonly float: WorkbenchFloatDrop;
	readonly hover: WorkbenchDragHover;
	readonly menu: WorkbenchContentMoveMenu;
	readonly scene: (terminalContextId: string) => WorkbenchContentMoveScene | null;
}

/**
 * Drags of this Area's contents by their tabs, and drops of any dragged content or whole Panel on its
 * Panels.
 */
interface WorkbenchPanelContentDrags {
	readonly float: WorkbenchFloatDrop;
	/**
	 * Moves a Panel of the active Tab to `direction` of another of its Panels, as a drop of a whole
	 * Panel that left this layout and came back to its own Tab does.
	 */
	readonly movePanel: (
		panelId: string,
		targetPanelId: string,
		direction: PanelSplitDirection,
	) => void;
	/** Follows a press on a content's tab, which a drag past the threshold turns into its drag. */
	readonly press: (
		event: ReactPointerEvent<HTMLElement>,
		panelId: string,
		contentId: string,
		label: string,
	) => void;
	/** This Area, which a drop on its Panels names. */
	readonly terminalContextId: string;
}

export interface WorkbenchPanelWorkspaceView {
	readonly onTerminalEdit?: ((presentationId: string) => void) | undefined;
	/** Terminal file links, which open in the file overlay; absent where it is not offered. */
	readonly terminalFileLinks?: WorkbenchPanelTerminalFileLinks | undefined;
	readonly terminalNotifications?: WorkbenchTerminalNotifications | undefined;
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	readonly admitTerminalBellEffect: (event: WorkbenchTerminalBellEffect) => boolean;
	readonly activateChildTerminal: (
		panelId: string,
		childPresentationId: TerminalPresentationId,
		source?: ActionInvocationSource,
	) => void;
	readonly activeTab: TabPanelWorkspace | null;
	/**
	 * How a new child terminal of a Panel starts; absent where the New Tab button offers no menu, which
	 * leaves the bottom bar's + and the Panel menu's row out.
	 */
	readonly childTerminalCreation: (panelId: string) => WorkbenchChildTerminalCreation | undefined;
	/**
	 * Where every child terminal drawer in the window starts below the top of its Panel's terminal
	 * area, as a share of that area, as this device last kept it; null before a person has moved a
	 * drawer's top edge.
	 */
	readonly childTerminalDrawerStart: number | null;
	/** Keeps where a moved drawer's top edge settled, as a share of its terminal area. */
	readonly resizeChildTerminalDrawer: (start: number) => void;
	/** A Panel's Change machine entry, where the Session offers one, as its main terminal's. */
	readonly panelMachineMenu: (panelId: string) => WorkbenchActionMenuEntry | undefined;
	readonly cancelPanelVisualSelection: (restoreSourceFocus: boolean) => void;
	readonly cancelClose: () => void;
	/** Whether the Server closes one child terminal, which gives child items their close button. */
	readonly canCloseChildTerminal: boolean;
	/** Closes one child terminal of a Panel of the active Tab, as its bottom bar item's close button. */
	readonly closeChildTerminal: (panelId: string, presentationId: TerminalPresentationId) => void;
	/** Whether the authority closes one content of a Panel, which gives content tabs their close button. */
	readonly canCloseContent: boolean;
	/** The file contents with unsaved edits, whose content tabs show a dot. */
	readonly unsavedContents: ReadonlySet<string>;
	/** Closes one content of a Panel of the active Tab, as its tab's close button, asking first as needed. */
	readonly closeContent: (panelId: string, contentId: string) => void;
	/**
	 * A content's Move to list in the active Tab, the same for its tab's right-click menu and the
	 * keyboard's menu; absent where the authority moves no content.
	 */
	readonly contentMoveGroups:
		| ((
				panelId: string,
				contentId: string,
				source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>,
		  ) => readonly WorkbenchActionMenuGroup[])
		| undefined;
	/** The content of this Area whose Move to menu the keyboard opened, until the menu closes. */
	readonly contentMoveTarget: WorkbenchContentMoveMenuTarget | null;
	/** Drags of contents and drops on Panels in the active Tab; absent where the authority moves none. */
	readonly contentDrags: WorkbenchPanelContentDrags | undefined;
	readonly closeContentMoveMenu: () => void;
	/** Adds a terminal content to a Panel of the active Tab; absent where the authority adds none. */
	readonly createContentTerminal:
		| ((panelId: string, source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>) => void)
		| undefined;
	/**
	 * Makes a Panel of the active Tab, with all its contents, a floating window; absent where the
	 * authority floats none. A floating window's only Panel of its only Tab is already one.
	 */
	readonly floatPanel:
		| {
				readonly floating: (panelId: string) => boolean;
				readonly run: (
					panelId: string,
					source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>,
				) => void;
		  }
		| undefined;
	/** Gives the keyboard back to the focused Panel's shown terminal. */
	readonly requestTerminalFocus: () => void;
	readonly renamePanel: (panelId: string, source?: ActionInvocationSource) => void;
	readonly confirmClose: () => void;
	readonly createTerminalTab: (source?: ActionInvocationSource) => void;
	/** Starts a held restore's terminal; absent where the authority holds no restore. */
	readonly restoreHeldTerminal?:
		| ((presentationId: string, directory: 'home' | 'saved') => Promise<void>)
		| undefined;
	/**
	 * Whether this window's last start of a held terminal in its saved folder found that folder
	 * gone, until the terminal starts; absent where the authority holds no restore.
	 */
	readonly heldFolderGone?: ((presentationId: string) => boolean) | undefined;
	readonly displayedRoot: PanelLayoutNode | null;
	readonly focusPanel: (panelId: string, source?: ActionInvocationSource) => void;
	readonly handlePanelVisualSelectionKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
	readonly handlePanelVisualSelectionPointerDown: (
		event: ReactPointerEvent<HTMLDivElement>,
	) => void;
	/**
	 * The machine each terminal names after its title where remote nodes run and the Session has
	 * saved a machine; null otherwise.
	 */
	readonly machineMarks: WorkbenchMachineMarks | null;
	/** Gives the file views the body of a Panel that shows a file content; absent until they load. */
	readonly attachFileContent?: WorkbenchPanelFileAttach | undefined;
	/**
	 * Gives the view of a file content the keys, where the focused Panel of the Area the keys act on
	 * shows it; absent where Panels show no files.
	 */
	readonly focusFileContent?: ((contentId: string) => void) | undefined;
	/** Shows a file content's file in the File Bar's Explorer; absent where the window has no File Bar. */
	readonly revealFileContent?: ((content: PanelFileContent) => void) | undefined;
	readonly maximizedPanelId: string | null;
	readonly messages: PanelWorkspaceMessages;
	readonly panelCount: number;
	readonly panelDrag: {
		readonly draggingPanelId: string | null;
		/** Where a release moves the Panel among its Tab's Panels; null where it moves nothing. */
		readonly dropTarget: PanelDropTarget | null;
		/**
		 * Whether the Panel alone fills its floating window, which steps aside while the drag runs
		 * and until a drop elsewhere settles.
		 */
		readonly emptiesWindow: boolean;
		/** Null once released: the drop can stay on screen after the pointer lets go. */
		readonly ghost: PanelDragGhost | null;
		readonly previewRoot: PanelLayoutNode | null;
		/** The presentation revision this drag belongs to. Only a layer showing it shows the drop. */
		readonly sourceRevision: string | null;
	};
	readonly panelVisualSelection: PanelVisualSelectionSession | null;
	readonly panelVisualSelectionLabel: string | undefined;
	readonly pendingClose: PendingPanelClose | null;
	/** Each reported Agent's status view by Presentation ID; a Panel header draws its displayed terminal's. */
	readonly presentationAgentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** Stops showing a released drop once no layer of its revision remains. */
	readonly releasePanelDragHold: (sourceRevision: string) => void;
	/** Closes a Panel of the active Tab with every terminal it holds, whichever one it shows. */
	readonly requestClose: (panelId: string, source?: ActionInvocationSource) => void;
	readonly sharedSplitResize: SharedSplitResize;
	readonly showPrimaryTerminal: (panelId: string, source?: ActionInvocationSource) => void;
	/** Shows one content of a Panel of the active Tab, as its tab does. */
	readonly showContent: (
		panelId: string,
		contentId: string,
		source?: ActionInvocationSource,
	) => void;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly splitPanel: (
		panelId: string,
		direction: PanelSplitDirection,
		source?: ActionInvocationSource,
	) => string | null;
	readonly startPanelDrag: (panelId: string, event: ReactPointerEvent<HTMLElement>) => void;
	readonly state: PanelWorkspaceState;
	/** The menu of the Sidebar row a bottom bar item stands for; empty opens none. */
	readonly terminalMenuEntries: (
		panelId: string,
		presentationId: TerminalPresentationId,
	) => readonly WorkbenchTerminalMenuEntry[];
	/** Where the File Bar's files and folders drop on terminals; absent where it is not offered. */
	readonly terminalPathDrops?: WorkbenchTerminalPathDrops | undefined;
	/** Where Find in Files reads a focused terminal's selected text; absent where it is not offered. */
	readonly terminalSelections?: WorkbenchTerminalSelections | undefined;
	readonly togglePanelMaximization: (panelId: string, source?: ActionInvocationSource) => void;
	readonly workspaceReference: RefObject<HTMLDivElement | null>;
}
