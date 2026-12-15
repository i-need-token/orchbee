import type {
	TerminalPresentationId,
	TerminalPresentationLifecycle,
} from '@orchbee/workbench-client-protocol';

export type PanelSplitDirection = 'above' | 'below' | 'left' | 'right';
export type PanelSplitOrientation = 'horizontal' | 'vertical';

export interface TerminalPresentation {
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
	 * What the natural title names for an Agent row: null when nothing is left or a console's launch
	 * path names only its program; absent until this window reads the terminal's title.
	 */
	readonly naturalTask?: string | null | undefined;
	readonly naturalTitle: string | null;
	readonly presentationId: TerminalPresentationId;
	readonly title: string;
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
	readonly editor: string;
	readonly kind: 'file';
	/** Its title, as the Server keeps it for readers that cannot read `editor`. */
	readonly label: string;
	/** The machine whose files it reads, `local` or a saved machine, which a move never changes. */
	readonly machine: string;
	/** The one file it shows, when it shows one. */
	readonly path: string | null;
}

export type PanelContent = PanelFileContent | PanelTerminalContent;

export interface PanelLeaf {
	/** In tab order, at least one, as every Client shares them. */
	readonly contents: readonly PanelContent[];
	readonly id: string;
	readonly kind: 'panel';
	/** The content this window shows, by `panelContentId`. */
	readonly shownContentId: string;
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
