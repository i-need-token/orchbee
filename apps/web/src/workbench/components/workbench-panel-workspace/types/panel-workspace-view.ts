import type { ActionInvocationSource, ActionRuntime, ActionScope } from '@orchbee/actions';
import type { TabStripNewTabSection } from '@orchbee/tab-strip';

import type { TerminalCloseImpact } from '../../../model/terminal-close-impact';
import type { WorkbenchAgentStatusView } from '../../../utils/formatWorkbenchAgentStatus';
import type { WorkbenchTerminalBellEffect } from '../../../model/WorkbenchTerminalBellEffectCoordinator';
import type { WorkbenchTerminalPathDrops } from '../../../file-bar-host/WorkbenchTerminalPathDrops';
import type { WorkbenchTerminalSelections } from '../../../file-bar-host/WorkbenchTerminalSelections';
import type {
	WorkbenchPanelTerminalFileLinks,
	WorkbenchPanelTerminalWebLinks,
	WorkbenchTerminalNotifications,
} from '../../../types/workbench-terminal-surface';
import type { WorkbenchMachineMarks } from '../../../types/workbench-other-machines';
import type { WorkbenchPanelAgentConversations } from '../../../types/workbench-panel-agent-conversations';
import type { WorkbenchProcessesPageHost } from '../../../types/workbench-processes-page';
import type {
	WorkbenchPanelFileTitles,
	WorkbenchPanelFileViews,
} from '../../../types/workbench-panel-file';
import type { WorkbenchUsagePageHost } from '../../../types/workbench-usage-page';
import type {
	WorkbenchWebPageHost,
	WorkbenchWebPageMenu,
} from '../../../types/workbench-web-pages';
import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../types/workbench-action-menu';
import type {
	WorkbenchContentMoveMenu,
	WorkbenchContentMoveMenuTarget,
} from '../../../model/WorkbenchMoveMenu';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import type { WorkbenchTabRowDrag } from '../../../model/WorkbenchTabRowDrag';
import type { WorkbenchDragGhost } from '../../../types/workbench-drag-ghost';
import type { WorkbenchChildTerminalCreation } from '../../../types/workbench-child-terminal-creation';
import type {
	PanelLayoutNode,
	PanelSplitDirection,
	PanelWorkspaceState,
	TabPanelWorkspace,
} from '../model/panel-workspace-state';
import type { PanelVisualSelectionSession } from '../model/panel-visual-selection';
import type {
	KeyboardEvent as ReactKeyboardEvent,
	PointerEvent as ReactPointerEvent,
	ReactNode,
	RefObject,
} from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

export interface PanelDropTarget {
	readonly direction: PanelSplitDirection;
	readonly panelId: string;
}

/** The Panel a drag the layout holds carries, whose name follows the pointer. */
interface PanelDragGhost extends WorkbenchDragGhost {
	readonly clientX: number;
	readonly clientY: number;
	/** Whether the place beneath the pointer shows the Panel itself, as a Tab row does. */
	readonly shownThere: boolean;
}

export interface PanelWorkspaceMessages {
	readonly cancel: string;
	readonly rename: string;
	readonly childPresentationsLabel: string;
	readonly close: string;
	readonly closeLastPanel: string;
	readonly closeTab: (tab: string) => string;
	/** The box that has closing ask no more, and what it does. */
	readonly closeStopAsking: string;
	readonly closeStopAskingEffect: string;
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
	/** The Panel menu's and the terminal right-click menu's Start Agent in this terminal. */
	readonly startAgentInTerminal: string;
	/** The bottom bar's +N item and what it is named. */
	readonly overflow: (count: number) => string;
	readonly overflowLabel: (count: number) => string;
	readonly splitBelow: string;
	readonly splitRight: string;
	readonly visualSelectionFocusLabel: string;
	readonly visualSelectionFocusTarget: (label: string) => string;
	readonly visualSelectionSwapLabel: string;
	readonly visualSelectionSwapTarget: (label: string) => string;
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
	/** Whether it offers the box that has closing ask no more. */
	readonly offersStopAsking: boolean;
	readonly panelId: string;
	/** Tells one question from the next; the same while it follows what its Panel shows. */
	readonly question: number;
	readonly tabTitle: string;
	/** What closes: the Panel's content, by its id and name. */
	readonly target: { readonly id: string; readonly name: string };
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
	readonly rowDrag: WorkbenchTabRowDrag;
	readonly menu: WorkbenchContentMoveMenu;
	/**
	 * Where a Panel dropped on what an Area of Tabs shows joins its Tab row, as a boundary among its
	 * Tabs before the move.
	 */
	readonly placeInRow: (terminalContextId: string) => number;
	/** A content's Move to list, read as its menu opens; absent without the Area commands. */
	readonly entries:
		| ((content: WorkbenchContentMoveMenuTarget) => readonly WorkbenchActionMenuEntry[])
		| undefined;
	/**
	 * The row of a Panel's menus that moves its content to the floating window, or out of it; absent
	 * without the Area commands.
	 */
	readonly floatRow:
		| ((
				content: WorkbenchContentMoveMenuTarget,
				source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>,
		  ) => WorkbenchActionMenuCommand | null)
		| undefined;
}

/** Drops of a dragged whole Panel on this Area's Panels. */
interface WorkbenchPanelContentDrags {
	readonly float: WorkbenchFloatDrop;
	readonly rowDrag: WorkbenchTabRowDrag;
	/**
	 * Moves a Panel of the active Tab to `direction` of another of its Panels, as a drop of a whole
	 * Panel that left this layout and came back to its own Tab does.
	 */
	readonly movePanel: (
		panelId: string,
		targetPanelId: string,
		direction: PanelSplitDirection,
	) => Promise<unknown>;
	/**
	 * Where a Panel dropped on what this Area shows joins its Tab row, as a boundary among its Tabs
	 * before the move: right after the Tab it shows.
	 */
	readonly placeInRow: () => number;
	/** This Area, which a drop on its Panels names. */
	readonly terminalContextId: string;
}

export interface WorkbenchPanelWorkspaceView {
	readonly onTerminalEdit?: ((presentationId: string) => void) | undefined;
	/** Terminal file links, which open in the file overlay; absent where it is not offered. */
	readonly terminalFileLinks?: WorkbenchPanelTerminalFileLinks | undefined;
	/**
	 * Terminal web links, which open as pages in the window or in the system browser; absent where the
	 * window shows no pages.
	 */
	readonly terminalWebLinks?: WorkbenchPanelTerminalWebLinks | undefined;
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
	 * The Agents a terminal of a Panel can start while it already runs, each starting in it; absent
	 * where the window starts no Agent in a running terminal, which leaves the Panel menu's row out.
	 */
	readonly terminalAgentStart?:
		| ((panelId: string, presentationId: string) => readonly TabStripNewTabSection[] | undefined)
		| undefined;
	/**
	 * Where every child terminal drawer in the window starts below the top of its Panel's terminal
	 * area, as a share of that area, as this device last kept it; null before a person has moved a
	 * drawer's top edge.
	 */
	readonly childTerminalDrawerStart: number | null;
	/** Keeps where a moved drawer's top edge settled, as a share of its terminal area. */
	readonly resizeChildTerminalDrawer: (start: number) => void;
	/**
	 * A Panel's Change machine entry, where the Session offers one, as its main terminal's or its web
	 * page's.
	 */
	readonly panelMachineMenu: (panelId: string) => WorkbenchActionMenuEntry | undefined;
	readonly cancelPanelVisualSelection: (restoreSourceFocus: boolean) => void;
	readonly cancelClose: () => void;
	/** Whether the Server closes one child terminal, which gives child items their close button. */
	readonly canCloseChildTerminal: boolean;
	/** Closes one child terminal of a Panel of the active Tab, as its bottom bar item's close button. */
	readonly closeChildTerminal: (panelId: string, presentationId: TerminalPresentationId) => void;
	/**
	 * A content's Move to list in the active Tab, for the keyboard's menu; absent where the authority
	 * moves no content.
	 */
	readonly contentMoveEntries:
		| ((panelId: string, contentId: string) => readonly WorkbenchActionMenuEntry[])
		| undefined;
	/** The row of a Panel's menus that moves its content to the floating window, or out of it. */
	readonly contentFloatRow: (
		panelId: string,
		source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>,
	) => WorkbenchActionMenuCommand | null;
	/** The content of this Area whose Move to menu the keyboard opened, until the menu closes. */
	readonly contentMoveTarget: WorkbenchContentMoveMenuTarget | null;
	/** Drops of whole Panels on Panels in the active Tab; absent where the authority moves none. */
	readonly contentDrags: WorkbenchPanelContentDrags | undefined;
	readonly closeContentMoveMenu: () => void;
	/** Gives the keyboard back to the focused Panel's shown terminal. */
	readonly requestTerminalFocus: () => void;
	readonly renamePanel: (panelId: string, source?: ActionInvocationSource) => void;
	/** Closes what the question names; `stopAsking` has closing ask no more from then on. */
	readonly confirmClose: (stopAsking: boolean) => void;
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
	/** The views that Panels show of file contents; absent until they load. */
	readonly fileViews?: WorkbenchPanelFileViews | undefined;
	/** What title bars say and offer of the files their Panels show; absent until that loads. */
	readonly fileTitles?: WorkbenchPanelFileTitles | undefined;
	/**
	 * Gives the view of a file content the keys, where the focused Panel of the Area the keys act on
	 * shows it; absent where Panels show no files.
	 */
	readonly focusFileContent?: ((contentId: string) => void) | undefined;
	/** A web page's own rows of a menu, as its card's buttons and its address bar's menu offer them. */
	readonly webPageMenu: WorkbenchWebPageMenu;
	/** Desktop's pages, which show in their Panels; null where a page shows as its card. */
	readonly webPages: WorkbenchWebPageHost | null;
	/** What the pages of ports and processes show; null where the Session does not list them. */
	readonly processesPages: WorkbenchProcessesPageHost | null;
	/** What the usage pages show; null where the Session has none. */
	readonly usagePages: WorkbenchUsagePageHost | null;
	readonly maximizedPanelId: string | null;
	readonly messages: PanelWorkspaceMessages;
	readonly panelCount: number;
	readonly panelDrag: {
		readonly draggingPanelId: string | null;
		/** Where a release moves the Panel among its Tab's Panels; null where it moves nothing. */
		readonly dropTarget: PanelDropTarget | null;
		readonly ghost: PanelDragGhost | null;
		readonly previewRoot: PanelLayoutNode | null;
		/** Whether the pointer let go, after which the drag shows its drop until the move settles. */
		readonly released: boolean;
		/** The presentation revision this drag belongs to. Only a layer showing it shows the drop. */
		readonly sourceRevision: string | null;
	};
	readonly panelVisualSelection: PanelVisualSelectionSession | null;
	readonly panelVisualSelectionLabel: string | undefined;
	readonly pendingClose: PendingPanelClose | null;
	/** Each reported Agent's status view by Presentation ID; a Panel header draws its displayed terminal's. */
	readonly presentationAgentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** Shows a Panel's Agent's conversation in place of its terminal; absent where none can. */
	readonly agentConversations?: WorkbenchPanelAgentConversations | undefined;
	/** Stops showing a released drop once no layer of its revision remains. */
	readonly releasePanelDragHold: (sourceRevision: string) => void;
	/** Closes a Panel of the active Tab with every terminal it holds, whichever one it shows. */
	readonly requestClose: (panelId: string, source?: ActionInvocationSource) => void;
	readonly sharedSplitResize: SharedSplitResize;
	readonly showPrimaryTerminal: (panelId: string, source?: ActionInvocationSource) => void;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly splitPanel: (
		panelId: string,
		direction: PanelSplitDirection,
		source?: ActionInvocationSource,
	) => string | null;
	/** Follows a press on a Panel's title bar; `icon` leads its title there. */
	readonly startPanelDrag: (
		panelId: string,
		event: ReactPointerEvent<HTMLElement>,
		icon: ReactNode,
	) => void;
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
