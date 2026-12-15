import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchFloatingAreaCorner } from '../../../../model/WorkbenchFloatingAreaModes';
import type { WorkbenchTerminalContext } from '../../../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalLastLines } from '../../../../types/workbench-terminal-last-lines';
import type { WorkbenchAgentStatusView } from '../../../../utils/formatWorkbenchAgentStatus';
import { WorkbenchAgentStateGlyph } from '../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import styles from './FloatingAreaPip.module.css';
import { useFloatingAreaPipDrag } from './hooks/useFloatingAreaPipDrag';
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
 * A floating window shrunk to picture in picture: a card that names what the window shows and how
 * many contents it holds, then the state of the Agent in a terminal it shows and that terminal's last
 * line, or a file's path. A click restores the window and a drag moves the card to another corner;
 * hovered, the card shows restore and close, whose name counts what closes with the window.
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
	const drag = useFloatingAreaPipDrag(onMove, area);
	const { panelWorkspaceStore } = context;
	const state = React.useSyncExternalStore(
		panelWorkspaceStore.subscribe,
		panelWorkspaceStore.getSnapshot,
		panelWorkspaceStore.getSnapshot,
	);
	const summary = floatingAreaSummary(state, panelWorkspaceStore.getActiveTabId());
	const several = summary.count > 1;
	const agentStatus =
		summary.presentationId === null ? undefined : agentStatuses.get(summary.presentationId);
	const lastLine = useFloatingAreaPipLastLine(lastLines, summary.presentationId);
	const { moved } = drag;
	return (
		<section
			aria-label={intl.formatMessage(workbenchMessages.floatingWindowLabel)}
			className={styles['root']}
			data-dragging={moved === null ? undefined : true}
			data-slot='workbench-floating-pip'
			data-terminal-context-id={context.terminalContextId}
			style={{
				'--ob-comp-workbench-floating-pip-drag-x': `${moved?.x ?? 0}px`,
				'--ob-comp-workbench-floating-pip-drag-y': `${moved?.y ?? 0}px`,
			}}
		>
			<button
				aria-label={intl.formatMessage(workbenchMessages.floatingWindowRestorePip, {
					name: summary.name,
				})}
				className={styles['restore']}
				onClick={() => {
					if (!drag.consumesClick()) onRestore();
				}}
				onLostPointerCapture={drag.onLostPointerCapture}
				onPointerDown={drag.onPointerDown}
				onPointerMove={drag.onPointerMove}
				onPointerUp={drag.onPointerUp}
				type='button'
			>
				<span className={styles['title']} data-slot='workbench-floating-pip-title'>
					<span className={styles['name']}>{summary.name}</span>
					{several ? (
						<span className={styles['count']}>
							{intl.formatMessage(workbenchMessages.floatingWindowPipCount, {
								count: summary.count,
							})}
						</span>
					) : null}
				</span>
				{agentStatus === undefined ? null : (
					<span className={styles['status']}>
						<WorkbenchAgentStateGlyph alignment='start' status={agentStatus} />
						<span className={styles['detail']}>{agentStatus.status}</span>
					</span>
				)}
				{lastLine === null ? null : <span className={styles['line']}>{lastLine}</span>}
				{summary.detail === null ? null : (
					<span className={styles['detail']}>{summary.detail}</span>
				)}
			</button>
			<div className={styles['buttons']}>
				<Button
					aria-label={intl.formatMessage(workbenchMessages.floatingWindowRestore)}
					onClick={onRestore}
					size='icon-sm'
					variant='ghost'
				>
					<ProductIcon name='screen-normal' />
				</Button>
				<Button
					aria-label={
						several
							? intl.formatMessage(workbenchMessages.floatingWindowCloseCount, {
									count: summary.count,
								})
							: intl.formatMessage(workbenchMessages.floatingWindowClose)
					}
					onClick={onClose}
					size='icon-sm'
					variant='ghost'
				>
					<ProductIcon name='close' />
				</Button>
			</div>
		</section>
	);
}
