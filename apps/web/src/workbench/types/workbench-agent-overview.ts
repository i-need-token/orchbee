import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { WorkbenchAgentStatusView } from '../utils/formatWorkbenchAgentStatus';
import type { WorkbenchAgentConfirmationChoice } from './workbench-agent-confirmations';

/** The Agent in the active Tab whose confirmations the Server offers to answer. */
export interface WorkbenchAgentConfirmationOfferView {
	/** The Agent's product name. */
	readonly agentLabel: string;
	readonly presentationId: TerminalPresentationId;
}

/** One Agent's Sidebar row: a main Agent row's main terminal, or a sub-Agent row. */
export interface WorkbenchWorkspaceAgentRowView {
	readonly accessibleLabel: string;
	/** The reported Agent, which picks its product mark. */
	readonly providerId: string;
	/** The Agent's product name, or a custom report's own name. */
	readonly agentLabel: string;
	/**
	 * How Orchbee answers this Agent's routine confirmations, with the answer that names its type;
	 * absent where the Server answers none for it.
	 */
	readonly confirmation?:
		| { readonly agentTypeLabel: string; readonly choice: WorkbenchAgentConfirmationChoice }
		| undefined;
	/** Whether this Agent's terminal is the focused Panel's shown terminal in the open Workspace. */
	readonly current: boolean;
	/** Whether the row shows the Agent's turn as finished, which a double-click marks as seen. */
	readonly finished: boolean;
	readonly kind: 'agent';
	/** The Panel holding the Agent's terminal; Rename and Close name it. */
	readonly panelId: string;
	readonly presentationId: TerminalPresentationId;
	/** Whether the terminal is its Panel's primary one, the only one Panel rename names. */
	readonly primary: boolean;
	readonly status: WorkbenchAgentStatusView;
	/** The state with why the confirmation the Agent shows waits for the person, where one does. */
	readonly statusReason?: string | undefined;
	readonly tabId: string;
	readonly terminalContextId: string;
	/** What names the Agent before its provider, by the TUI's rule; empty leaves the provider alone. */
	readonly titleLabel: string;
	readonly unreadLabel?: string | undefined;
}

/** A main terminal that runs no Agent, which its main Agent row names by the terminal icon and name. */
export interface WorkbenchWorkspaceTerminalRowView {
	readonly accessibleLabel: string;
	readonly current: boolean;
	readonly kind: 'terminal';
	readonly panelId: string;
	readonly presentationId: TerminalPresentationId;
	readonly tabId: string;
	readonly terminalContextId: string;
	/** The terminal's name, by the Tab's terminal-title function. */
	readonly title: string;
}

/** A state glyph that stands in for a folded row and opens its terminal. */
export interface WorkbenchAgentStatusGlyphView extends Pick<
	WorkbenchAgentStatusView,
	'shape' | 'status' | 'tone'
> {
	/** What the glyph that opens the Agent's terminal is named, as its row is. */
	readonly accessibleLabel: string;
	/** Whether it stands for the shown terminal, which a status line underlines while its row is hidden. */
	readonly current: boolean;
	/** The Agent's identity as its row shows it: its title and provider. */
	readonly identity: string;
	readonly kind: 'agent';
	readonly presentationId: TerminalPresentationId;
	/** Why a confirmation waits, which the glyph's tooltip names in place of the state word, as its row's does. */
	readonly statusReason?: string | undefined;
}

/** The terminal icon that stands in a folded line for a main terminal that runs no Agent. */
export interface WorkbenchTerminalGlyphView {
	readonly accessibleLabel: string;
	readonly current: boolean;
	/** The terminal's name. */
	readonly identity: string;
	readonly kind: 'terminal';
	readonly presentationId: TerminalPresentationId;
}

/** One Panel that holds an Agent: its main terminal's row with its sub-Agents beneath. */
export interface WorkbenchMainAgentRowView {
	/** The row's name with its folded sub-Agents' states and unread, while it is folded. */
	readonly accessibleLabel: string;
	/**
	 * Whether the row takes the current fill: its main terminal is shown, or a sub-Agent of its fold
	 * is.
	 */
	readonly current: boolean;
	/** Whether its sub-Agent rows show; otherwise the status line under it lists their states. */
	readonly expanded: boolean;
	readonly foldLabel: string;
	readonly main: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
	/** The main terminal's glyph, else the terminal icon, as a folded Workspace's line starts. */
	readonly mainGlyph: WorkbenchAgentStatusGlyphView | WorkbenchTerminalGlyphView;
	readonly panelId: string;
	/** The sub-Agents' glyphs most urgent first, as the folded row's status line lists them. */
	readonly subGlyphs: readonly WorkbenchAgentStatusGlyphView[];
	/** The sub-Agents in canonical order. */
	readonly subRows: readonly WorkbenchWorkspaceAgentRowView[];
	/** Unread from a sub-Agent, which the folded row carries. */
	readonly subUnreadLabel?: string | undefined;
	readonly unfoldLabel: string;
}

export interface WorkbenchWorkspaceAgentOverviewView {
	readonly agentLabel: string;
	readonly collapseLabel: string;
	readonly countLabel: string;
	readonly expandLabel: string;
	/** Whether the Agent rows show beneath the Workspace; otherwise its second line lists their states. */
	readonly expanded: boolean;
	/** Each distinct Agent state in words, most urgent first, as the folded Workspace's name adds. */
	readonly foldedStatusLabel: string;
	/**
	 * Whether a row beneath the Workspace shows the current fill, which the Workspace row then leaves
	 * to it. In simple mode the Workspace row stands for the main terminal.
	 */
	readonly currentRowShown: boolean;
	/** One row per Panel that holds an Agent, in canonical Tab and Panel order. */
	readonly mainRows: readonly WorkbenchMainAgentRowView[];
	readonly projectId: string | null;
	/** Whether the Workspace, folded with exactly one main Agent row, shows that row on its own row. */
	readonly simple: boolean;
	/** The most urgent row state. */
	readonly status: WorkbenchAgentStatusView;
	readonly unreadLabel?: string | undefined;
	readonly workspaceId: string;
}
