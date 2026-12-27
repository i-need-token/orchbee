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
	/** The folder the Agent's terminal is in, as its shell last said; null until it says one. */
	readonly folder: string | null;
	readonly kind: 'agent';
	/** The Panel holding the Agent's terminal; Rename and Close name it. */
	readonly panelId: string;
	readonly presentationId: TerminalPresentationId;
	/** Whether the terminal is its Panel's primary one, the only one Panel rename names. */
	readonly primary: boolean;
	/**
	 * Since when the Agent has shown its state, in Unix milliseconds, for a state worth timing: it
	 * works, waits for the person, has finished or has failed. Null for an Agent at rest and where
	 * the Server does not say.
	 */
	readonly since: number | null;
	readonly status: WorkbenchAgentStatusView;
	readonly tabId: string;
	readonly terminalContextId: string;
	/** What names the Agent before its provider, by the TUI's rule; empty leaves the provider alone. */
	readonly titleLabel: string;
}

/** A main terminal that runs no Agent, which its main Agent row names by the terminal icon and name. */
export interface WorkbenchWorkspaceTerminalRowView {
	readonly accessibleLabel: string;
	readonly current: boolean;
	/** The folder the terminal is in, as its shell last said; null until it says one. */
	readonly folder: string | null;
	readonly kind: 'terminal';
	readonly panelId: string;
	readonly presentationId: TerminalPresentationId;
	readonly tabId: string;
	readonly terminalContextId: string;
	/** The terminal's name, by the Tab's terminal-title function. */
	readonly title: string;
}

/** A state glyph that stands in for a folded row. */
export interface WorkbenchAgentStatusGlyphView extends Pick<
	WorkbenchAgentStatusView,
	'shape' | 'tone'
> {
	/** Whether it stands for the shown terminal, which a status line underlines while its row is hidden. */
	readonly current: boolean;
	readonly kind: 'agent';
	readonly presentationId: TerminalPresentationId;
}

/** The terminal icon that stands in a folded line for a main terminal that runs no Agent. */
export interface WorkbenchTerminalGlyphView {
	readonly current: boolean;
	readonly kind: 'terminal';
	readonly presentationId: TerminalPresentationId;
}

/** One Panel that holds an Agent: its main terminal's row with its sub-Agents beneath. */
export interface WorkbenchMainAgentRowView {
	/** The row's name with its folded sub-Agents' states, while it is folded. */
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
	/** Each distinct sub-Agent state in words, most urgent first; null without sub-Agents. */
	readonly subStatusLabel: string | null;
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
	 * to it.
	 */
	readonly currentRowShown: boolean;
	/** One row per Panel that holds an Agent, in canonical Tab and Panel order. */
	readonly mainRows: readonly WorkbenchMainAgentRowView[];
	readonly projectId: string | null;
	/** The most urgent row state. */
	readonly status: WorkbenchAgentStatusView;
	readonly workspaceId: string;
}

/** The Agents of one Project's Workspaces, or of those in no Project, taken together. */
export interface WorkbenchProjectAgentsView {
	/**
	 * Their most urgent state where the person is needed: one waits for an answer, or one failed. Null
	 * while none needs them; a finished turn, which the list and the card tell, is no such state.
	 */
	readonly asking: WorkbenchAgentStatusView | null;
	/** Their states in words, most urgent first. */
	readonly statesLabel: string;
}
