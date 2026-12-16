import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchFloatingAreaCorner } from '../../../../model/WorkbenchFloatingAreaModes';
import type { WorkbenchAgentStatusView } from '../../../../utils/formatWorkbenchAgentStatus';
import { WorkbenchAgentStateGlyph } from '../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import styles from './FloatingPipCard.module.css';
import { useFloatingPipCardDrag } from './hooks/useFloatingPipCardDrag';

interface FloatingPipCardProps {
	/** The state of the Agent in a terminal the window shows; absent without one. */
	readonly agentStatus: WorkbenchAgentStatusView | undefined;
	/** The terminal area's floating windows' layer, between whose corners a drag moves the card. */
	readonly area: HTMLElement | null;
	/** The close button's name, which says what closes, or hides, with the window. */
	readonly closeLabel: string;
	/** How many contents the window holds, which the card counts after the name past one. */
	readonly count: number;
	/** A line beneath, as a file's path or the view the window shows; null without one. */
	readonly detail: string | null;
	/** The window's id among the floating ones, by which the layer places the card. */
	readonly id: string;
	/** The last line of a terminal the window shows; null without one. */
	readonly lastLine: string | null;
	/** What the window shows, which the card names. */
	readonly name: string;
	readonly onClose: () => void;
	/** Moves the card to another corner of the terminal area. */
	readonly onMove: (corner: WorkbenchFloatingAreaCorner) => void;
	readonly onRestore: () => void;
	/** The Area of Tabs the window is, which the focus routing reads; absent for the File Bar's. */
	readonly terminalContextId: string | undefined;
}

/**
 * A floating window shrunk to picture in picture: a card that names what the window shows and how
 * many contents it holds, then what its window says beneath. A click restores the window and a drag
 * moves the card to another corner; hovered, the card shows restore and close.
 */
export function FloatingPipCard({
	agentStatus,
	area,
	closeLabel,
	count,
	detail,
	id,
	lastLine,
	name,
	onClose,
	onMove,
	onRestore,
	terminalContextId,
}: FloatingPipCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const drag = useFloatingPipCardDrag(onMove, area);
	const { moved } = drag;
	return (
		<section
			aria-label={intl.formatMessage(workbenchMessages.floatingWindowLabel)}
			className={styles['root']}
			data-dragging={moved === null ? undefined : true}
			data-floating-window-id={id}
			data-slot='workbench-floating-pip'
			data-terminal-context-id={terminalContextId}
			style={{
				'--ob-comp-workbench-floating-pip-drag-x': `${moved?.x ?? 0}px`,
				'--ob-comp-workbench-floating-pip-drag-y': `${moved?.y ?? 0}px`,
			}}
		>
			<button
				aria-label={intl.formatMessage(workbenchMessages.floatingWindowRestorePip, { name })}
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
					<span className={styles['name']}>{name}</span>
					{count > 1 ? (
						<span className={styles['count']}>
							{intl.formatMessage(workbenchMessages.floatingWindowPipCount, { count })}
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
				{detail === null ? null : <span className={styles['detail']}>{detail}</span>}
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
				<Button aria-label={closeLabel} onClick={onClose} size='icon-sm' variant='ghost'>
					<ProductIcon name='close' />
				</Button>
			</div>
		</section>
	);
}
