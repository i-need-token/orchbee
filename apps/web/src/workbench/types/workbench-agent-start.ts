import type {
	TerminalPresentationId,
	WorkbenchAgentCatalog,
	WorkbenchAgentDraft,
	WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

/** One machine's Agent catalog as the Workbench reads it; the revision stays with the reader. */
export type WorkbenchAgentCatalogSnapshot = Omit<WorkbenchAgentCatalog, 'revision'>;

/** A machine's Agent catalog, read from the Server; product names and commands come from it. */
export interface WorkbenchAgentCatalogSource {
	/** Null until the first catalog arrives; the last catalog stays when the reading stops. */
	getSnapshot(): WorkbenchAgentCatalogSnapshot | null;
	subscribe(listener: () => void): () => void;
	/** Asks for a new lookup of installed Agents; its result arrives as a later catalog. */
	refresh(): void;
}

/**
 * The Agent catalogs of the Session's other machines. The Session looks for a machine's Agents only
 * once a window asked for its catalog.
 */
export interface WorkbenchMachineAgentCatalogs {
	/** The catalogs that arrived so far, by machine; a new map with every change of one. */
	getSnapshot(): ReadonlyMap<string, WorkbenchAgentCatalogSnapshot>;
	/** The catalog of a machine by its ID, which this window reads from the first call on. */
	on(machine: string): WorkbenchAgentCatalogSource;
	subscribe(listener: () => void): () => void;
}

/**
 * The Agents of a machine, `local` for this computer: null until they are known, and undefined where
 * the Session does not tell that machine's.
 */
export type WorkbenchAgentsOn = (
	machine: string,
) => WorkbenchAgentCatalogSnapshot | null | undefined;

/** Where a started Agent opens, in the order the dialog offers them; New Tab is the default. */
export const WORKBENCH_AGENT_START_PLACES = [
	'new-tab',
	'split-right',
	'split-down',
	'new-worktree',
] as const;

export type WorkbenchAgentStartPlace = (typeof WORKBENCH_AGENT_START_PLACES)[number];

/**
 * The machine a start in `place` opens on, `local` for this computer, whose Agents it can start.
 * `workspaceId` names the Workspace a new-Tab start opens in, else the current one.
 */
export type WorkbenchAgentStartMachine = (
	place: WorkbenchAgentStartPlace,
	workspaceId?: string,
) => string;

/** The Workspace a sidebar start opens its new Tab in, and the name its row shows. */
export interface WorkbenchAgentStartWorkspace {
	readonly id: string;
	readonly name: string;
}

/** Sidebar entry points backed by the Agent catalogs of the machines the Workspaces are on. */
export interface WorkbenchWorkspaceAgentLaunch {
	/**
	 * The Agents of the machine a new Tab of the Workspace opens on: null until they are known, and
	 * undefined where the Session does not tell that machine's.
	 */
	readonly agentsIn: (workspaceId: string) => WorkbenchAgentCatalogSnapshot | null | undefined;
	/** Asks for a new lookup of the installed Agents of that machine. */
	readonly refresh: (workspaceId: string) => void;
	readonly start: (workspaceId: string, providerId: WorkbenchAgentStartProvider) => void;
}

/** An earlier conversation of an Agent that a new Tab opens. */
export interface WorkbenchAgentStartConversation {
	/** The Tab the new one stands beside, in its Area of Tabs. */
	readonly besideTabId: string;
	/** The folder the conversation is of; null for the one a new Tab of the Workspace starts in. */
	readonly folder: string | null;
	readonly id: string;
}

/** Starts an Agent in one of its earlier conversations, in a new Tab that shows that conversation. */
export type WorkbenchAgentConversationStart = (
	providerId: WorkbenchAgentStartProvider,
	conversation: WorkbenchAgentStartConversation,
) => void;

/** One Agent to start and where it opens. */
export interface WorkbenchAgentStartInput {
	/** The earlier conversation a new-Tab start goes on with, which also says where its Tab stands. */
	readonly conversation?: WorkbenchAgentStartConversation;
	readonly place: WorkbenchAgentStartPlace;
	readonly providerId: WorkbenchAgentStartProvider;
	/** The Area of Tabs a new-Tab start adds its Tab to, such as the floating window's. */
	readonly terminalContextId?: string;
	readonly workspaceId?: string;
}

/** The person's first message to a draft's Agent: sent once it takes one, or left in its input box. */
export interface WorkbenchAgentDraftMessage {
	readonly kind: 'draft' | 'send';
	readonly text: string;
}

/** What became of a change to a draft: the Session holds it, the draft is gone, or nothing reached it. */
export type WorkbenchAgentDraftUpdate =
	| { readonly kind: 'gone' }
	| { readonly kind: 'not-updated' }
	| { readonly kind: 'updated' };

/** Why a draft's start started no terminal, which leaves the draft as it was. */
export type WorkbenchAgentDraftNotStarted =
	/** The Session's terminals cannot start one now. */
	| 'busy'
	/** The Session could not start the terminal in the draft's folder. */
	| 'failed'
	/** The request never reached the Session. */
	| 'not-sent'
	/** Whether it started is not known, as where the connection ended on the way. */
	| 'unknown'
	/** The Session's terminals are unavailable. */
	| 'unavailable';

/** What became of a start of a draft. */
export type WorkbenchAgentDraftStart =
	/** Its terminal started, and the Agent's interface stream tells how the first message goes. */
	| { readonly kind: 'started' }
	/** The Presentation holds no draft any longer: it started elsewhere, or closed. */
	| { readonly kind: 'gone' }
	| { readonly kind: 'not-started'; readonly reason: WorkbenchAgentDraftNotStarted };

/**
 * The Agent starts the Session holds as drafts, each in a Panel's main Presentation until a person
 * starts it; absent where the Session holds none. The Session never holds what the person writes.
 */
export interface WorkbenchAgentDrafts {
	/** Replaces the draft's Agent, choices, folder and machine together; the last change wins. */
	update(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
	): Promise<WorkbenchAgentDraftUpdate>;
	/** Starts the draft in place as `draft` says, with the person's first message, if any. */
	start(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		message: WorkbenchAgentDraftMessage | null,
	): Promise<WorkbenchAgentDraftStart>;
}
