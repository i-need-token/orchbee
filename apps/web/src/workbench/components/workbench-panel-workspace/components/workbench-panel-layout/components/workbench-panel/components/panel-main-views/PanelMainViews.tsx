import * as React from 'react';

import type { WorkbenchConversationAgent } from '../../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../../types/workbench-panel-agent-conversations';
import type { WorkbenchTerminalPresentationReadiness } from '../../../../../../../../types/workbench-terminal-surface';
import type { PanelConversationHeading } from '../../../../../../model/PanelConversationHeading';
import type { TerminalPresentation } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import type { MainViews } from '../../hooks/useMainViews';
import { PanelConversation } from '../panel-conversation/PanelConversation';
import { PanelMainView } from '../panel-main-view/PanelMainView';

interface PanelMainViewsProps {
	/** Whether the view that stands there takes the keys by itself. */
	readonly autoFocus: boolean;
	/** Whether its Panel shows this terminal, as the drawer does not lie over it, or is open on it. */
	readonly displayed: boolean;
	/** Each number larger than the last gives the conversation the keys. */
	readonly focusRequest: number;
	/** Takes what names the conversation that shows, for the header above it. */
	readonly heading: PanelConversationHeading;
	readonly layer: TerminalTabPresentationLayer;
	readonly layoutSettled: boolean;
	readonly panelId: string;
	/** Draws the terminal itself, `displayed` while its Panel shows it, on the layer it stands in. */
	readonly renderTerminal: (
		displayed: boolean,
		layer: TerminalTabPresentationLayer,
		reportReadiness?: (readiness: WorkbenchTerminalPresentationReadiness) => void,
	) => React.ReactNode;
	/** The page a new conversation starts on, while that is what stands there. */
	readonly start?: React.ReactNode;
	readonly terminal: TerminalPresentation;
	readonly view: WorkbenchPanelWorkspaceView;
	readonly views: MainViews;
}

/** What a conversation that leaves tells the header, which goes on naming it while its picture shows. */
const keepHeading = (): void => undefined;

/**
 * Draws what stands in the place of a terminal, a Panel's main one or the child its drawer shows. The
 * conversation takes the terminal's place, which leaves this window's view of the terminal; the
 * terminal keeps running at its size. The one of the two that leaves lies over the one that comes
 * until that shows something, and holds nothing any more.
 */
export function PanelMainViews({
	autoFocus,
	displayed,
	focusRequest,
	heading,
	layer,
	layoutSettled,
	panelId,
	renderTerminal,
	start,
	terminal,
	view,
	views,
}: PanelMainViewsProps): React.ReactNode {
	const conversations = view.agentConversations;
	const { agent, leaves, reportShown, reportTerminal, surface, terminalReadied } = views;
	React.useEffect(() => {
		if (surface !== 'conversation') heading.show(null);
	}, [heading, surface]);

	const incoming: TerminalTabPresentationLayer = { ...layer, mode: 'incoming' };
	const retained: TerminalTabPresentationLayer = { ...layer, mode: 'retained' };
	const renderConversation = (
		of: WorkbenchConversationAgent,
		from: WorkbenchPanelAgentConversations,
		leaving: boolean,
	): React.ReactNode => (
		<PanelConversation
			agent={of}
			autoFocus={autoFocus && !leaving}
			conversations={from}
			focusRequest={focusRequest}
			layer={leaving ? retained : layer}
			layoutSettled={layoutSettled}
			panelId={panelId}
			presentation={terminal}
			reportShown={leaving ? undefined : reportShown}
			showHeading={leaving ? keepHeading : heading.show}
			view={view}
		/>
	);
	let stands: React.ReactNode;
	if (views.view === 'start' && start !== undefined) stands = start;
	else if (views.view === 'conversation' && conversations !== undefined && agent !== undefined) {
		stands = renderConversation(agent, conversations, false);
	} else stands = renderTerminal(displayed, layer, reportTerminal);
	let left: React.ReactNode = null;
	if (leaves?.view === 'terminal') left = renderTerminal(false, retained);
	else if (leaves !== null && conversations !== undefined) {
		left = renderConversation(leaves.agent, conversations, true);
	}
	const reportReadied = (readiness: WorkbenchTerminalPresentationReadiness): void => {
		reportTerminal(readiness);
		if (readiness === 'redraw-ready') {
			conversations?.sessions.readied.isReady(terminal.presentationId);
		}
	};
	return (
		<>
			{terminalReadied ? (
				<PanelMainView beneath key='terminal'>
					{renderTerminal(false, incoming, reportReadied)}
				</PanelMainView>
			) : null}
			<PanelMainView key={views.view}>{stands}</PanelMainView>
			{leaves === null ? null : (
				<PanelMainView
					key={leaves.view}
					leaves={leaves.view === 'conversation' ? 'picture' : 'view'}
				>
					{left}
				</PanelMainView>
			)}
		</>
	);
}
