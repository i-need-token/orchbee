import type {
	TerminalPresentationId,
	TerminalPresentationLifecycle,
	WorkbenchAgentDraft,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchProcessesView } from '../../../types/workbench-processes';

export type PanelSplitDirection = 'above' | 'below' | 'left' | 'right';
export type PanelSplitOrientation = 'horizontal' | 'vertical';

export interface TerminalPresentation {
	/**
	 * The Agent start a Panel's main Presentation holds in place of a terminal until a person starts
	 * it, which a Session that holds drafts sends; absent for every other Presentation.
	 */
	readonly agentDraft?: WorkbenchAgentDraft | undefined;
	/**
	 * The title of the conversation the Agent in the terminal holds, which a Session that reads it
	 * sends; it names the Presentation after a name a person chose and ahead of everything else, but
	 * never in a notification. Absent while the Agent's conversation has none.
	 */
	readonly conversationTitle?: string | undefined;
	/**
	 * The label the Server gave the terminal when it was created. No person chose it, so only an
	 * Agent row shows it, as the TUI's does, and never an automatic number.
	 */
	readonly creationLabel?: string | undefined;
	readonly currentCwd: string | null;
	/** A name a person chose, which outranks everything the terminal reports about itself. */
	readonly customTitle?: string | undefined;
	readonly lifecycle: TerminalPresentationLifecycle;
	/**
	 * The name a new conversation with an Agent gives the Presentation ahead of everything its
	 * terminal reports about itself, while it holds the conversation's draft and then while the Agent
	 * its start ran goes on; absent otherwise.
	 */
	readonly newConversationTitle?: string | undefined;
	/**
	 * What the natural title names for an Agent row: null when nothing is left or a console's launch
	 * path names only its program; absent until this window reads the terminal's title.
	 */
	readonly naturalTask?: string | null | undefined;
	readonly naturalTitle: string | null;
	readonly presentationId: TerminalPresentationId;
	/**
	 * What names the Presentation in this window while its Panel shows its Agent's conversation, so
	 * that nothing of the terminal names it; absent otherwise.
	 */
	readonly shownConversation?: ShownConversationName | undefined;
	readonly title: string;
}

/** What names a conversation in the window whose Panel shows it. */
export interface ShownConversationName {
	/**
	 * The title this window read of it, which stands in where the Session sends none and, as that
	 * one, is never in a notification; null for a conversation without one.
	 */
	readonly title: string | null;
	/** Its name without a title, which says only whose conversation it is. */
	readonly untitled: string;
}

/** A main terminal with its child terminals, a Panel's content its main Presentation names. */
export interface PanelTerminalContent {
	/** The child terminal this window shows in place of the main one; null shows the main one. */
	readonly activeChildPresentationId: TerminalPresentationId | null;
	readonly childPresentations: readonly TerminalPresentation[];
	readonly kind: 'terminal';
	readonly primaryPresentation: TerminalPresentation;
}

/** A file, or another view the File Bar's editors open, which only they read from `editor`. */
export interface PanelFileContent {
	readonly contentId: string;
	/**
	 * The view it shows; null for a file a layout placed by its path, until a window that shows it
	 * names the view a File Bar open shows that file in.
	 */
	readonly editor: string | null;
	readonly kind: 'file';
	/** Its title, as the Server keeps it for readers that cannot read `editor`. */
	readonly label: string;
	/** The machine whose files it reads, `local` or a saved machine, which a move never changes. */
	readonly machine: string;
	/** The one file it shows, when it shows one. */
	readonly path: string | null;
}

/**
 * Whose logins a web page uses: the Session's Default profile, a named one, which carries the name
 * the Session's catalog gives it, or a Temporary one.
 */
export type PanelWebProfile =
	| { readonly kind: 'default' }
	| { readonly kind: 'named'; readonly name: string; readonly profileId: string }
	| { readonly kind: 'temporary'; readonly temporaryId: string };

/** A web page, which Desktop runs on its machine and lays over the Panel's body. */
export interface PanelWebContent {
	readonly contentId: string;
	readonly kind: 'web';
	/** The machine `localhost` and LAN names resolve on, `local` or a saved machine. */
	readonly machine: string;
	readonly profile: PanelWebProfile;
	/**
	 * The title the page last named, empty while it names none; a new blank page's says it is one, in
	 * the person's language.
	 */
	readonly title: string;
	/** The address it shows; null for a new blank page. */
	readonly url: string | null;
}

/** The page of what runs in the Session's terminals, which has a category for ports and processes. */
export interface PanelProcessesContent {
	readonly contentId: string;
	readonly kind: 'processes';
	/** The page's name, in the person's language. */
	readonly title: string;
	readonly view: WorkbenchProcessesView;
}

/** The page of what the Agents used on every machine. */
export interface PanelUsageContent {
	readonly contentId: string;
	readonly kind: 'usage';
	/** The page's name, in the person's language. */
	readonly title: string;
}

export type PanelContent =
	| PanelFileContent
	| PanelProcessesContent
	| PanelTerminalContent
	| PanelUsageContent
	| PanelWebContent;

export interface PanelLeaf {
	/**
	 * What the Panel holds, as every Client shares it: a terminal with its children, a file, a web page,
	 * the page of ports and processes, or the usage page.
	 */
	readonly content: PanelContent;
	readonly id: string;
	readonly kind: 'panel';
}

interface PanelSplitChild {
	readonly id: string;
	readonly node: PanelLayoutNode;
	readonly weight: number;
}

export interface PanelSplit {
	readonly children: readonly PanelSplitChild[];
	readonly id: string;
	readonly kind: 'split';
	readonly orientation: PanelSplitOrientation;
}

export type PanelLayoutNode = PanelLeaf | PanelSplit;
