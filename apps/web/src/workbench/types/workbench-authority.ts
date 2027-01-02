import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { TabStripArrangementChange } from '@orchbee/tab-strip';
import type {
	TerminalPresentationId,
	UserLaunchProfile,
	UserLaunchProfileCatalog,
	WorkbenchAgentChoices,
	WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import type {
	LiveIntentsTaken,
	LiveInterfaceIntent,
	LiveInterfaceReply,
	LiveStoredFile,
} from '../../agent-conversation-live';
import type { WorkbenchAgentConfirmations } from './workbench-agent-confirmations';
import type {
	WorkbenchAgentConversations,
	WorkbenchAgentInterfaces,
	WorkbenchAgentLookups,
} from './workbench-agent-conversations';
import type {
	WorkbenchAgentCatalogSource,
	WorkbenchAgentDrafts,
	WorkbenchMachineAgentCatalogs,
} from './workbench-agent-start';
import type { WorkbenchConfiguredCommands } from './workbench-configured-commands';
import type { WorkbenchFocusedPanel, WorkbenchPanelTerminal } from './workbench-focused-panel';
import type { WorkbenchNavigationIcons } from './workbench-navigation-icons';
import type { WorkbenchProcesses } from './workbench-processes';
import type { WorkbenchUsage } from './workbench-usage';
import type { WorkbenchWebContents } from './workbench-web-contents';
import type { WorkbenchWorktrees } from './workbench-worktrees';

/** A change to how Projects name, group, and order Workspaces. */
export type WorkbenchAuthorityNavigationChange =
	| { readonly type: 'project-dissolved'; readonly projectId: string }
	| { readonly type: 'project-renamed'; readonly projectId: string; readonly name: string }
	| {
			readonly type: 'project-reordered';
			readonly projectId: string;
			readonly beforeProjectId: string | null;
	  }
	| {
			readonly type: 'workspace-project-created';
			readonly workspaceId: string;
			readonly name: string;
	  }
	| {
			readonly type: 'workspace-project-set';
			readonly workspaceId: string;
			readonly projectId: string | null;
	  }
	/** Moves a Workspace to its place in a Project's list, or among those outside any Project. */
	| {
			readonly type: 'workspace-moved';
			readonly workspaceId: string;
			readonly projectId: string | null;
			readonly beforeWorkspaceId: string | null;
	  }
	| {
			readonly type: 'workspace-updated';
			readonly workspaceId: string;
			readonly name: string;
	  };

type WorkbenchAuthorityPanelDirection = 'above' | 'below' | 'left' | 'right';

/** Names a Tab, because a command can settle after this Client has moved to another. */
interface WorkbenchAuthorityTabTarget {
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** A change to how the Panels of one Tab share its space, in every Client that shows it. */
export type WorkbenchAuthoritySplitRatioChange = WorkbenchAuthorityTabTarget &
	(
		| {
				readonly type: 'split-ratio-set';
				/** The first side's share, out of 100. */
				readonly leadingWeight: number;
				readonly splitId: string;
		  }
		/** Grows or shrinks the Panel's side of its nearest split on that axis by one step. */
		| {
				readonly type: 'panel-size-adjusted';
				readonly adjustment: 'narrower' | 'shorter' | 'taller' | 'wider';
				readonly panelId: string;
		  }
		/** Gives every Panel the same share along each axis, as far as the authority's limit allows. */
		| { readonly type: 'panels-equalized' }
	);

/** A change to the Workbench structure every Client shares, in this Workbench's own vocabulary. */
export type WorkbenchAuthorityChange =
	| WorkbenchAuthorityNavigationChange
	| WorkbenchAuthoritySplitRatioChange
	| (WorkbenchAuthorityTabTarget & {
			readonly type: 'panel-renamed';
			readonly panelId: string;
			readonly label: string | null;
	  })
	| {
			readonly type: 'tab-renamed';
			readonly label: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly type: 'tabs-changed';
			readonly change: TabStripArrangementChange;
			readonly terminalContextId: string;
	  }
	| (WorkbenchAuthorityTabTarget & {
			readonly type: 'panel-moved';
			readonly direction: WorkbenchAuthorityPanelDirection;
			readonly panelId: string;
			readonly targetPanelId: string;
	  })
	| (WorkbenchAuthorityTabTarget & {
			readonly type: 'panels-swapped';
			readonly panelId: string;
			readonly targetPanelId: string;
	  })
	| WorkbenchAuthorityMachineChange;

/**
 * Where remote nodes run, places a level of the Session on `machine`: `local` for this computer,
 * otherwise a saved machine. A Workspace's and a Tab's later terminals start there while running
 * ones stay where they run; a terminal starts again there and the one it replaces stops. With
 * `whenIdle`, a terminal that runs a program stays, and the authority asks to be confirmed.
 */
export interface WorkbenchAuthorityMachineChange {
	readonly type: 'machine-set';
	readonly level:
		| { readonly kind: 'workspace'; readonly workspaceId: string }
		| (WorkbenchAuthorityTabTarget & { readonly kind: 'tab' })
		| (WorkbenchAuthorityTabTarget & {
				readonly kind: 'terminal';
				readonly panelId: string;
				/** The terminal by its Presentation, its main terminal or a child; absent, the main one. */
				readonly presentationId?: string | undefined;
		  });
	readonly machine: string;
	readonly whenIdle: boolean;
}

/**
 * The terminals of a Workspace that are neither idle nor ended, by Presentation: `running` where one
 * runs something, `unknown` where nobody could tell in time, as on a machine nothing reaches.
 */
export type WorkbenchBusyTerminals = ReadonlyMap<string, 'running' | 'unknown'>;

/** A Workspace with its first terminal. The authority names it and commits it as one change. */
export type WorkbenchAuthorityCreation =
	/**
	 * What New Workspace asks for: one in the folder where `workspaceId` stands, on its machine, or
	 * for null where this Client works, and in the Project named, or in none. The focused Panel, where
	 * it is that Workspace's, says where the person works in it; else its first terminal answers.
	 */
	| {
			readonly focusedPanel: WorkbenchFocusedPanel | null;
			readonly projectId: string | null;
			readonly type: 'workspace-created-beside';
			readonly workspaceId: string | null;
	  }
	| {
			readonly type: 'workspace-created-at-path';
			/** The machine whose folder `path` is, which the Workspace runs on; absent for this computer. */
			readonly machine?: string | undefined;
			/** Its name; absent for one the authority takes from the folder. */
			readonly name?: string | undefined;
			readonly path: string;
			readonly projectId: string | null;
	  }
	| {
			readonly type: 'workspace-created';
			readonly directoryId: string;
			readonly projectId: string | null;
	  };

/** A new Workspace with its first terminal. */
export interface WorkbenchAuthorityWorkspaceReceipt {
	readonly workspaceId: string;
}

/** A new Project, which has no Workspace yet. */
export interface WorkbenchAuthorityProjectReceipt {
	readonly projectId: string;
}

/** A Tab with its first terminal, committed as one change. */
export interface WorkbenchAuthorityTabCreation {
	/** What the start of `agentStart` passes, as the earlier conversation it goes on with. */
	readonly agentChoices?: WorkbenchAgentChoices | undefined;
	/**
	 * Holds the start of `agentStart` as a draft in place of a terminal until a person starts it; only
	 * where the authority holds drafts.
	 */
	readonly agentDraft?: true | undefined;
	/** The Agent the new terminal runs first; the Server delivers the start, and this Client types nothing. */
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	/** Where the terminal starts. Without one, the authority chooses as it does for any new Tab. */
	readonly cwd?: string | undefined;
	/** Null goes last, in no group. */
	readonly placement:
		| { readonly kind: 'after-tab'; readonly tabId: string }
		/** Follows its source with the same name, pin, and group, and none of its terminals. */
		| { readonly kind: 'duplicate'; readonly tabId: string }
		| { readonly groupId: string; readonly kind: 'in-group' }
		| { readonly kind: 'new-group' }
		| null;
	/**
	 * Starts the terminal with this saved launch profile instead of the default, once, without
	 * changing the default. One no longer saved as shown, or that this Client cannot start, settles
	 * `blocked` with `launch-profile-unavailable` and creates nothing.
	 */
	readonly profile?: UserLaunchProfile | undefined;
	readonly terminalContextId: string;
}

/** The saved launch profiles a new Tab can start with, as every Client of the Session shares them. */
export interface WorkbenchLaunchProfiles {
	/** Holds its identity until the catalog changes. */
	getSnapshot(): Pick<UserLaunchProfileCatalog, 'defaultProfileId' | 'profiles'>;
	subscribe(listener: () => void): () => void;
}

export interface WorkbenchAuthorityTabReceipt {
	readonly tabId: string;
	readonly terminalContextId: string;
	/** False when the Tab exists and its terminal is still starting, failed, or may not have started. */
	readonly terminalStarted: boolean;
}

/** Several Tabs of one terminal context, each copied right after itself, in the order shown. */
export interface WorkbenchAuthorityTabDuplication {
	readonly tabIds: readonly string[];
	readonly terminalContextId: string;
}

/** Why a Duplicate left some of its Tabs uncopied. */
export type WorkbenchTabDuplicationStop =
	| 'changed'
	| 'deadline'
	| 'not-created'
	| 'terminal-not-started';

/** How a duplication of several Tabs ended: every copy started, or where it stopped. */
export type WorkbenchAuthorityTabDuplicationReport =
	| { readonly kind: 'duplicated' }
	| {
			/** Copies that exist, whether or not their terminals started. */
			readonly created: number;
			readonly kind: 'stopped';
			readonly stop: WorkbenchTabDuplicationStop;
			readonly total: number;
	  };

/** A terminal joining a Tab's Panels by a split, committed as one change. */
export interface WorkbenchAuthorityPanelTerminalCreation extends WorkbenchAuthorityTabTarget {
	/** The Agent the new terminal runs first; the Server delivers the start, and this Client types nothing. */
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	/** Where the terminal starts. Without one, the authority chooses as it does for any new terminal. */
	readonly cwd?: string | undefined;
	readonly direction: WorkbenchAuthorityPanelDirection;
	/** The Panel that is split. */
	readonly panelId: string;
}

/** A child terminal added to a Panel, after its main terminal and every child it already holds. */
export interface WorkbenchAuthorityChildTerminalCreation extends WorkbenchAuthorityTabTarget {
	/** The Agent the new terminal runs first; the Server delivers the start, and this Client types nothing. */
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	/** Where the terminal starts. Without one, the authority chooses as it does for any new terminal. */
	readonly cwd?: string | undefined;
	/** The Panel that holds the new child terminal. */
	readonly panelId: string;
	/**
	 * Starts the terminal with this saved launch profile instead of the default, as a new Tab does. One
	 * no longer saved as shown settles `blocked` with `launch-profile-unavailable` and creates nothing.
	 */
	readonly profile?: UserLaunchProfile | undefined;
}

export interface WorkbenchAuthorityPanelTerminalReceipt extends WorkbenchAuthorityTabTarget {
	/** The new Panel of a split, or the Panel that holds a new child terminal. */
	readonly panelId: string;
	readonly presentationId: string;
	/** False when the terminal is still starting, failed, or may not have started. */
	readonly terminalStarted: boolean;
}

/** Something whose terminals end for every Client. */
export type WorkbenchAuthorityClosure =
	/** Closes only what runs nothing; otherwise settles `blocked` with `confirmation-required`. */
	| { readonly type: 'workspace-close-if-idle'; readonly workspaceId: string }
	| { readonly type: 'workspace-close'; readonly workspaceId: string }
	| { readonly type: 'project-workspaces-close'; readonly projectId: string }
	/**
	 * Closes in the given order, each waiting for the one before it, and stops at the first failure.
	 * Several Tabs close as one operation of the authority, which this Client only follows.
	 */
	| {
			readonly type: 'tabs-close';
			readonly terminalContextId: string;
			readonly tabIds: readonly string[];
	  }
	/**
	 * As `tabs-close`, only if no Tab runs anything; otherwise settles `blocked` with
	 * `confirmation-required`.
	 */
	| {
			readonly type: 'tabs-close-if-idle';
			readonly terminalContextId: string;
			readonly tabIds: readonly string[];
	  }
	/**
	 * Settles when the authority accepts it, and the Panel leaves with a later publication. A Tab's
	 * last Panel takes the Tab with it, and that close settles as a Tab's close does. With
	 * `presentationId`, only that child terminal leaves; the Panel and its Tab stay.
	 */
	| {
			readonly type: 'panel-close';
			readonly terminalContextId: string;
			readonly tabId: string;
			readonly panelId: string;
			readonly presentationId?: string | undefined;
	  }
	/** As `panel-close`, only if what it closes runs nothing; otherwise as `tabs-close-if-idle` refuses. */
	| {
			readonly type: 'panel-close-if-idle';
			readonly terminalContextId: string;
			readonly tabId: string;
			readonly panelId: string;
			readonly presentationId?: string | undefined;
	  }
	/**
	 * Closes one content of a Panel, named by its content identity: a file at once, a terminal with its
	 * child terminals as a Panel's close does. A Panel's last content takes the Panel with it, and that
	 * close settles as `panel-close` does.
	 */
	| {
			readonly type: 'content-close';
			readonly terminalContextId: string;
			readonly tabId: string;
			readonly panelId: string;
			readonly contentId: string;
	  }
	/** As `content-close`, only if what it closes runs nothing; otherwise as `tabs-close-if-idle` refuses. */
	| {
			readonly type: 'content-close-if-idle';
			readonly terminalContextId: string;
			readonly tabId: string;
			readonly panelId: string;
			readonly contentId: string;
	  };

/** What an authority takes from the Action asking it: cancellation, and the commit point to mark. */
export type WorkbenchAuthorityContext = Pick<ActionExecutionContext, 'markCommitted' | 'signal'>;

/**
 * What a close takes besides cancellation and the commit point. A Workspace or Project close calls
 * `markLeft` once, when the Server accepts it and its Workspaces leave this Client's view, before
 * the close settles; a later failure or lost outcome shows them again with its result. The close of
 * one Tab or its last Panel's calls it as the Tab leaves the strip: at the acceptance, or, for a
 * close that joins one that ended without closing the Tab, once a read finds it closing. A set of
 * Tabs and a Panel of several never call it.
 */
export interface WorkbenchAuthorityCloseContext extends WorkbenchAuthorityContext {
	/**
	 * The person in this window chose to leave the pages of the close that the Session knows ask
	 * before they are left, which then close without asking; any other page still asks, and a close it
	 * keeps is refused `page-unsaved` again. A content's if-idle close never carries it.
	 */
	readonly leaveConfirmed?: boolean | undefined;
	readonly markLeft?: (() => void) | undefined;
}

/** How starting the terminal of a Presentation a restore held ended. */
export type WorkbenchHeldRestoreOutcome =
	/** The terminal was created; a failed launch shows its own guidance in the Panel. */
	| { readonly agentNotResumed: boolean; readonly kind: 'created' }
	/** Retry or Reopen found the saved directory unavailable, so the Panel stays held. */
	| { readonly kind: 'directory-unavailable' }
	/** Nothing started: the hold changed, the Server refused, or the outcome is unknown. */
	| { readonly kind: 'not-started' };

/** The Server gave up resuming an Agent conversation after a restart and typed nothing. */
export interface WorkbenchAgentNotResumed {
	/** The provider-registry ID, such as `claude-code`; never a session. */
	readonly providerId: string;
	readonly reason: 'prompt-unconfirmed' | 'terminal-too-old';
}

/** The Server's resume facts as news: each one once, only while it is fresh. */
export interface WorkbenchAgentResumeNotices {
	/** Calls `listener` with the newest fact each snapshot brings that this Client has not seen. */
	subscribe(listener: (notice: WorkbenchAgentNotResumed) => void): () => void;
}

/** The Agent start a new Tab, split or Worktree carried did not happen, as the Server found. */
export interface WorkbenchAgentStartFailure {
	/** The terminal the Agent was to run in. */
	readonly presentationId: TerminalPresentationId;
	readonly providerId: WorkbenchAgentStartProvider;
	readonly reason:
		| 'exited'
		| 'not-found'
		| 'prompt-unconfirmed'
		| 'terminal-too-old'
		| 'unsupported-shell';
}

/** The Server's start facts as news: each one once, only while it is fresh and newer than the listener. */
export interface WorkbenchAgentStartNotices {
	/** Calls `listener` with the newest fact each snapshot brings that this Client has not seen. */
	subscribe(listener: (notice: WorkbenchAgentStartFailure) => void): () => void;
}

/** Starts the terminal of a held restore in its saved directory or the home folder, once. */
export interface WorkbenchHeldRestores {
	restore(
		presentationId: string,
		directory: 'home' | 'saved',
	): Promise<WorkbenchHeldRestoreOutcome>;
}

/** A file content to open in a Workspace, as `content.file.open` names it. */
interface WorkbenchFileContentOpen {
	/**
	 * A new Tab of an Area of Tabs at `index`, a boundary among its Tabs, or at its end; or of the
	 * Workspace's floating window; or a new Panel on that side of a Panel, which an authority that
	 * splits none for a file answers `unsupported`.
	 */
	readonly destination:
		| {
				readonly direction: WorkbenchAuthorityPanelDirection;
				readonly kind: 'split';
				readonly panelId: string;
				readonly tabId: string;
				readonly terminalContextId: string;
		  }
		| { readonly kind: 'float' }
		| {
				readonly index?: number | undefined;
				readonly kind: 'new-tab';
				readonly terminalContextId: string;
		  };
	/** What the File Bar's editors read; equal text on one machine names the same view. */
	readonly editor: string;
	readonly label: string;
	/** The machine whose files it reads: `local` or a saved machine. */
	readonly machine: string;
	/** The one file it shows, when it shows one. */
	readonly path?: string | undefined;
	readonly workspaceId: string;
}

/** Where a file content stands once it opened, or the Tab where the same view already stood. */
export interface WorkbenchFileContentOpened {
	readonly contentId: string;
	/** Whether the same view was open already, which then stays where it was. */
	readonly existing: boolean;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** A file content's new title, file or `editor` text, as a rename or Save As changes them. */
interface WorkbenchFileContentUpdate {
	readonly contentId: string;
	readonly editor?: string | undefined;
	readonly label?: string | undefined;
	readonly path?: string | undefined;
}

/** Where a new Workspace beside the focused one opens while that one runs on another machine. */
interface WorkbenchOtherMachinePlace {
	/** The machine the focused Workspace runs on, which the new Workspace runs on too. */
	readonly machine: string;
	/** The folder there a new Workspace beside it opens in. */
	readonly directory: string;
	/** That machine's home folder, which `~` names; null where the machine did not say. */
	readonly home: string | null;
}

/** Where a content moves; an Area of Tabs left out is the content's own. */
export type WorkbenchContentDestination =
	/** A new Panel on that side of the target Panel, or of the whole Tab without one. */
	| {
			readonly direction: WorkbenchAuthorityPanelDirection;
			readonly kind: 'split';
			readonly tabId: string;
			readonly targetPanelId?: string | undefined;
			readonly terminalContextId?: string | undefined;
	  }
	/**
	 * A new Tab of that Area of Tabs at `index`, a boundary among its Tabs before the move that counts
	 * a source Tab the move closes, joining the group of the Tab before it; left out, at the end in no
	 * group. An index is sent only with the Area commands.
	 */
	| {
			readonly index?: number | undefined;
			readonly kind: 'new-tab';
			readonly terminalContextId?: string | undefined;
	  }
	/** The floating window of the content's Workspace. */
	| { readonly kind: 'float' };

/** An Area of a Workspace: an Area of Tabs by its terminal context, or the Workspace's File Bar. */
export type WorkbenchAreaReference =
	| { readonly kind: 'file-bar' }
	| { readonly kind: 'tabs'; readonly terminalContextId: string };

/** Where a Tab, or a whole Tab Group, moves out of its Area of Tabs. */
export type WorkbenchTabDestination =
	/**
	 * Another Area of Tabs, of any Workspace, at `index`, a boundary among its Tabs before the move,
	 * or at its end.
	 */
	| {
			readonly index?: number | undefined;
			readonly kind: 'area';
			readonly terminalContextId: string;
	  }
	/** A new Area of the source's Workspace on that side of a docked Area, or of the whole layout. */
	| {
			readonly direction: WorkbenchAuthorityPanelDirection;
			readonly kind: 'new-area';
			readonly target?: WorkbenchAreaReference | undefined;
	  }
	/** The floating window of the source's Workspace. */
	| { readonly kind: 'float' };

/** Where a whole Area moves. */
export type WorkbenchAreaDestination =
	/** Docked on that side of a docked Area, or along that edge of the whole layout. */
	| {
			readonly direction: WorkbenchAuthorityPanelDirection;
			readonly kind: 'edge';
			readonly target?: WorkbenchAreaReference | undefined;
	  }
	/** Docked on that side of all that a split of the layout holds. */
	| {
			readonly direction: WorkbenchAuthorityPanelDirection;
			readonly kind: 'split-edge';
			readonly splitId: string;
	  }
	/** An Area of Tabs into the floating window, whose Tabs it joins where the Workspace has one. */
	| { readonly kind: 'float' }
	/** The floating window's Area back into the layout. */
	| { readonly kind: 'layout' };

/**
 * A change to a Workspace's Areas. Each names its source by its full place, so what moved already
 * never moves again from where this Client last saw it.
 */
export type WorkbenchAreaChange =
	| (WorkbenchAuthorityTabTarget & {
			readonly contentId: string;
			readonly destination: WorkbenchContentDestination;
			readonly panelId: string;
			readonly type: 'content-move';
	  })
	/** The whole Panel becomes a new Tab of its Workspace's floating window. */
	| (WorkbenchAuthorityTabTarget & { readonly panelId: string; readonly type: 'panel-float' })
	/** The whole Panel becomes a new Tab of that Area of Tabs, placed as a content's new Tab is. */
	| (WorkbenchAuthorityTabTarget & {
			readonly index?: number | undefined;
			readonly panelId: string;
			readonly targetTerminalContextId: string;
			readonly type: 'panel-new-tab';
	  })
	/**
	 * The whole Panel joins another Tab: on `direction` of its Panel `targetPanelId`, or right of every
	 * Panel of that Tab without them.
	 */
	| (WorkbenchAuthorityTabTarget & {
			readonly direction?: WorkbenchAuthorityPanelDirection | undefined;
			readonly panelId: string;
			readonly targetPanelId?: string | undefined;
			readonly targetTabId: string;
			readonly targetTerminalContextId: string;
			readonly type: 'panel-to-tab';
	  })
	/** An Area's Tabs join the end of another Area of Tabs, and the Area leaves. */
	| {
			readonly targetTerminalContextId: string;
			readonly terminalContextId: string;
			readonly type: 'area-merge';
	  }
	/** One Tab, or a whole Tab Group by its group, moves out of its Area of Tabs. */
	| {
			readonly destination: WorkbenchTabDestination;
			readonly moved:
				| { readonly groupId: string; readonly kind: 'group' }
				| { readonly kind: 'tab'; readonly tabId: string };
			readonly terminalContextId: string;
			readonly type: 'tab-relocate';
	  }
	/** A whole Area of the Workspace moves in its layout, floats, or goes back into the layout. */
	| {
			readonly area: WorkbenchAreaReference;
			readonly destination: WorkbenchAreaDestination;
			readonly type: 'area-relocate';
			readonly workspaceId: string;
	  }
	/** The share of a split's first part, from the one this Client last saw. */
	| {
			readonly previousRatio: number;
			readonly ratio: number;
			readonly splitId: string;
			readonly type: 'area-split-ratio';
			readonly workspaceId: string;
	  };

/** Where a change left what it moved: its Area of Tabs, with the Tab, Panel and content it names. */
export interface WorkbenchAreaChangeReceipt {
	readonly contentId?: string | undefined;
	readonly panelId?: string | undefined;
	readonly tabId?: string | undefined;
	readonly terminalContextId: string;
}

/**
 * Whoever decides the shared Workbench when this Client does not. A result settles only once this
 * Client's read model holds what it reports, so the caller can act on what it reads next. A caller
 * never repeats a change whose outcome is unknown.
 */
export interface WorkbenchAuthority {
	/**
	 * Whether this Server takes the Area commands: a Panel content's own move and close, a merge of a
	 * floating Area, file contents, and a Panel's float.
	 */
	readonly areaCommands?: boolean | undefined;
	/**
	 * Opens a file content in a Panel or the floating window; the same view on the same machine stays
	 * where it is and is named instead. Offered only with the Area commands.
	 */
	readonly openFileContent?:
		| ((
				context: WorkbenchAuthorityContext,
				request: WorkbenchFileContentOpen,
		  ) => Promise<ActionResult<WorkbenchFileContentOpened>>)
		| undefined;
	/**
	 * Moves a content, a Panel, a Tab or a whole Area, merges an Area of Tabs into another, or shares
	 * the space of two Areas anew. Offered only with the Area commands.
	 */
	readonly changeAreas?:
		| ((
				context: WorkbenchAuthorityContext,
				change: WorkbenchAreaChange,
		  ) => Promise<ActionResult<WorkbenchAreaChangeReceipt>>)
		| undefined;
	/** Changes a file content's title, file or `editor` text. Offered only with the Area commands. */
	readonly updateFileContent?:
		| ((
				context: WorkbenchAuthorityContext,
				update: WorkbenchFileContentUpdate,
		  ) => Promise<ActionResult<void>>)
		| undefined;
	/** Whether this Server accepts an Agent start on a child target and a close of one child. */
	readonly childTerminalActions?: boolean | undefined;
	/** Whether this Server changes the machine each level runs on, where remote nodes run. */
	readonly machinePlacement?: boolean | undefined;
	/**
	 * Reads which terminals of a Workspace run something now, a Workspace's terminals on every machine;
	 * null without an answer. Absent where no Server reads it.
	 */
	readonly busyTerminals?:
		| ((workspaceId: string) => Promise<WorkbenchBusyTerminals | null>)
		| undefined;
	/**
	 * The Session's commands on web pages, where it serves them; Settings then shows the settings that
	 * govern pages.
	 */
	readonly webContents?: WorkbenchWebContents | undefined;
	/** What runs in the Session's terminals and the page that lists it, where the Session does. */
	readonly processes?: WorkbenchProcesses | undefined;
	/** The icons people chose for Projects and Workspaces, where the Session keeps them. */
	readonly navigationIcons?: WorkbenchNavigationIcons | undefined;
	/** What the Agents used on each machine and the page that shows it, where the Session asks. */
	readonly usage?: WorkbenchUsage | undefined;
	/** The smallest share either side of a split can hold, out of 100. */
	readonly minimumSplitPercent: number;
	/**
	 * Marks the finished turn of the Agent in a Presentation's terminal as seen, as typed input there
	 * does; absent where the Server takes no other acknowledgement.
	 */
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	/**
	 * Starts an Agent in the terminal a Presentation shows, which already runs: the Session types the
	 * start, with the person's launch settings, at an idle prompt of its shell and never into a running
	 * program. Resolves to whether the Session took the start; one it took that then types nothing, or
	 * whose Agent does not run, says why through `agentStartNotices`. Absent where no Server starts an
	 * Agent in a running terminal.
	 */
	readonly startAgentInTerminal?:
		| ((
				presentationId: TerminalPresentationId,
				providerId: WorkbenchAgentStartProvider,
		  ) => Promise<boolean>)
		| undefined;
	/**
	 * Carries out an intent of the person on the screen of the Agent in a Presentation's terminal, while
	 * that terminal is still the one they saw. `known` are texts this window holds that the Agent's
	 * input box or queue may hold too. Absent where no Server acts on Agents' screens.
	 */
	readonly actOnAgentInterface?:
		| ((
				presentationId: TerminalPresentationId,
				intent: LiveInterfaceIntent,
				known: readonly string[],
		  ) => Promise<LiveInterfaceReply>)
		| undefined;
	/**
	 * This computer's Agents; absent where no Server publishes the Session's Agent catalog, so no Agent
	 * can be started.
	 */
	readonly agentCatalog?: WorkbenchAgentCatalogSource | undefined;
	/** Absent where the Session tells only this computer's Agents, so none starts on another machine. */
	readonly machineAgentCatalogs?: WorkbenchMachineAgentCatalogs | undefined;
	/** Absent where no Server answers Agent confirmations for the person. */
	readonly agentConfirmations?: WorkbenchAgentConfirmations | undefined;
	/** Absent where no Server reads the conversations of the Agents in its terminals. */
	readonly agentConversations?: WorkbenchAgentConversations | undefined;
	/** Absent where no Server holds an Agent's start as a draft until a person starts it. */
	readonly agentDrafts?: WorkbenchAgentDrafts | undefined;
	/** Absent where no Server reads its Agents' screens for a conversation view to show. */
	readonly agentInterfaces?: WorkbenchAgentInterfaces | undefined;
	/**
	 * The intents beyond its usual ones that `actOnAgentInterface` takes: the Agent's commands, the
	 * person's Ctrl+C, and an answer to its question whether to trust its folder; absent where it takes
	 * none of them.
	 */
	readonly agentInterfaceIntents?: LiveIntentsTaken | undefined;
	/** Absent where no Server answers what an Agent offers a conversation view. */
	readonly agentLookups?: WorkbenchAgentLookups | undefined;
	/** Absent where no Server resumes Agent conversations after a restart. */
	readonly agentResumeNotices?: WorkbenchAgentResumeNotices | undefined;
	/** Absent where no Server delivers the Agent start a new terminal carries. */
	readonly agentStartNotices?: WorkbenchAgentStartNotices | undefined;
	/**
	 * Stores a file on the machine that runs a Presentation's terminal, for the conversation of its
	 * Agent to name in a message, `progress` hearing the share of it stored so far; that machine keeps
	 * it for a week. Absent where no Server stores files there.
	 */
	readonly storeTerminalFile?:
		| ((
				presentationId: TerminalPresentationId,
				file: File,
				progress: (share: number) => void,
		  ) => Promise<LiveStoredFile>)
		| undefined;
	/** Absent where this authority runs no configured commands. */
	readonly configuredCommands?: WorkbenchConfiguredCommands | undefined;
	change(
		context: WorkbenchAuthorityContext,
		change: WorkbenchAuthorityChange,
	): Promise<ActionResult<void>>;
	/**
	 * `blocked` means nothing closed, with `scope-changed` when the target is no longer what the person
	 * was shown. `failed` keeps what is known: `outcome-unknown`, or how a close that was accepted
	 * stopped. Its details hold the operation identity when the target alone cannot name it.
	 */
	close(
		context: WorkbenchAuthorityCloseContext,
		closure: WorkbenchAuthorityClosure,
	): Promise<ActionResult<void>>;
	/** A completed creation without a receipt exists, but this Client can no longer read it. */
	create(
		context: WorkbenchAuthorityContext,
		creation: WorkbenchAuthorityCreation,
	): Promise<ActionResult<WorkbenchAuthorityWorkspaceReceipt>>;
	/** Makes a Project without any Workspace, after the Projects there are. */
	createProject(
		context: WorkbenchAuthorityContext,
		name: string,
	): Promise<ActionResult<WorkbenchAuthorityProjectReceipt>>;
	/** A completed creation without a receipt exists, but this Client can no longer read it. */
	createChildTerminal(
		context: WorkbenchAuthorityContext,
		creation: WorkbenchAuthorityChildTerminalCreation,
	): Promise<ActionResult<WorkbenchAuthorityPanelTerminalReceipt>>;
	/** A completed creation without a receipt exists, but this Client can no longer read it. */
	createPanelTerminal(
		context: WorkbenchAuthorityContext,
		creation: WorkbenchAuthorityPanelTerminalCreation,
	): Promise<ActionResult<WorkbenchAuthorityPanelTerminalReceipt>>;
	/** A completed creation without a receipt exists, but this Client can no longer read it. */
	createTab(
		context: WorkbenchAuthorityContext,
		creation: WorkbenchAuthorityTabCreation,
	): Promise<ActionResult<WorkbenchAuthorityTabReceipt>>;
	/**
	 * Copies several Tabs as one operation that copies them one at a time and stops at the first it
	 * cannot copy with a started terminal. Nothing is repeated, and no Client can cancel it once
	 * started; a completed report says how it ended.
	 */
	duplicateTabs(
		context: WorkbenchAuthorityContext,
		duplication: WorkbenchAuthorityTabDuplication,
	): Promise<ActionResult<WorkbenchAuthorityTabDuplicationReport>>;
	/** Absent where no restore holds a Presentation for an unavailable directory. */
	readonly heldRestores?: WorkbenchHeldRestores | undefined;
	/**
	 * Where a new Workspace beside the focused one opens while that one runs on another machine than
	 * this computer; null for one on this computer or without an open Workspace. Absent where no
	 * Workspace runs on another machine.
	 */
	readonly otherMachinePlace?:
		| ((focusedPanel: WorkbenchFocusedPanel | null) => Promise<WorkbenchOtherMachinePlace | null>)
		| undefined;
	/** Absent where every new Tab starts with the default launch profile. */
	readonly launchProfiles?: WorkbenchLaunchProfiles | undefined;
	/**
	 * Where the terminal a Workspace's Panel shows stands now: the directory its shell reported, else
	 * its process's, else the Workspace's own; null without an answer. For a draft of an Agent's start,
	 * which has no terminal yet, the folder it starts in. Absent where nothing reads it.
	 */
	readonly terminalDirectory?:
		| ((workspaceId: string, panel: WorkbenchPanelTerminal) => Promise<string | null>)
		| undefined;
	/**
	 * The Presentation the Session's product terminal `terminalId` is bound to now, or null while
	 * none is; absent where terminals have no product identity.
	 */
	readonly terminalPresentation?:
		| ((terminalId: string) => TerminalPresentationId | null)
		| undefined;
	/**
	 * Whether a machine stopped the terminal of a Presentation for good, so that closing it ends
	 * nothing there; absent where no machine stops this Session's terminals.
	 */
	readonly terminalStopped?: ((presentationId: TerminalPresentationId) => boolean) | undefined;
	/** Reports when what a confirmation of `closure` describes has changed. Returns how to stop. */
	watchClose(closure: WorkbenchAuthorityClosure, onChanged: () => void): () => void;
	/** Absent where this authority cannot reach Git for its Workspaces. */
	readonly worktrees?: WorkbenchWorktrees | undefined;
}
