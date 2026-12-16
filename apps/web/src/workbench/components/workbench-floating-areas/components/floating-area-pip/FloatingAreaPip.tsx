import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchFloatingAreaCorner } from '../../../../model/WorkbenchFloatingAreaModes';
import type { WorkbenchTerminalContext } from '../../../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalLastLines } from '../../../../types/workbench-terminal-last-lines';
import type { WorkbenchAgentStatusView } from '../../../../utils/formatWorkbenchAgentStatus';
import { FloatingPipCard } from '../floating-pip-card/FloatingPipCard';
import { useFloatingAreaPipLastLine } from './hooks/useFloatingAreaPipLastLine';
import { floatingAreaSummary } from './utils/floatingAreaSummary';

interface FloatingAreaPipProps {
	/** The Agent state of each terminal, by its Presentation. */
	readonly agentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** The terminal area's floating windows' layer, between whose corners a drag moves the card. */
	readonly area: HTMLElement | null;
	readonly context: WorkbenchTerminalContext;
	/** The last line of a terminal the card shows, where the window reads them. */
	readonly lastLines: WorkbenchTerminalLastLines | undefined;
	readonly onClose: () => void;
	/** Moves the card to another corner of the terminal area. */
	readonly onMove: (corner: WorkbenchFloatingAreaCorner) => void;
	readonly onRestore: () => void;
}

/**
 * A floating Area of Tabs shrunk to picture in picture: its card names the content the window shows
 * and how many contents it holds, then the state of the Agent in a terminal it shows and that
 * terminal's last line, or a file's path. The close button's name counts what closes with the window.
 */
export function FloatingAreaPip({
	agentStatuses,
	area,
	context,
	lastLines,
	onClose,
	onMove,
	onRestore,
}: FloatingAreaPipProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { panelWorkspaceStore } = context;
	const state = React.useSyncExternalStore(
		panelWorkspaceStore.subscribe,
		panelWorkspaceStore.getSnapshot,
		panelWorkspaceStore.getSnapshot,
	);
	const summary = floatingAreaSummary(state, panelWorkspaceStore.getActiveTabId());
	const lastLine = useFloatingAreaPipLastLine(lastLines, summary.presentationId);
	return (
		<FloatingPipCard
			agentStatus={
				summary.presentationId === null ? undefined : agentStatuses.get(summary.presentationId)
			}
			area={area}
			closeLabel={
				summary.count > 1
					? intl.formatMessage(workbenchMessages.floatingWindowCloseCount, {
							count: summary.count,
						})
					: intl.formatMessage(workbenchMessages.floatingWindowClose)
			}
			count={summary.count}
			detail={summary.detail}
			id={context.terminalContextId}
			lastLine={lastLine}
			name={summary.name}
			onClose={onClose}
			onMove={onMove}
			onRestore={onRestore}
			terminalContextId={context.terminalContextId}
		/>
	);
}
