import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	ProductIcon,
} from '@orchbee/ui/components';
import * as React from 'react';

import type {
	WorkbenchTerminalLeftRow,
	WorkbenchTerminalsLeftList,
} from '../../hooks/useWorkbenchTerminalsLeft';
import { WorkbenchAgentStateGlyph } from '../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import styles from './WorkbenchTerminalsLeftDialog.module.css';

interface WorkbenchTerminalsLeftDialogProps {
	readonly list: WorkbenchTerminalsLeftList;
}

/**
 * The terminals left on older Terminal Hosts, one row each with the glyph, name, Agent and state its
 * sidebar row shows, and Go to and Restart. Restart all, beside more than one row, restarts them one
 * at a time; Close holds the focus, so Enter restarts nothing. A row says its restart while it runs
 * and its failure after.
 */
export function WorkbenchTerminalsLeftDialog({
	list,
}: WorkbenchTerminalsLeftDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const closeButton = React.useRef<HTMLButtonElement>(null);
	const closeLabel = intl.formatMessage(workbenchMessages.updateTerminalsLeftClose);
	return (
		<Dialog
			open={list.open}
			onOpenChange={(open) => {
				if (!open) list.close();
			}}
			onOpenChangeComplete={(open) => {
				if (!open) list.onClosed();
			}}
		>
			<DialogContent
				className={styles['surface']}
				closeLabel={closeLabel}
				data-slot='workbench-terminals-left-dialog'
				finalFocus={list.finalFocus}
				initialFocus={closeButton}
			>
				<DialogHeader className={styles['header']}>
					<DialogTitle className={styles['title']}>
						{intl.formatMessage(workbenchMessages.updateTerminalsLeftTitle)}
					</DialogTitle>
					<DialogDescription className={styles['description']}>
						{intl.formatMessage(workbenchMessages.updateTerminalsLeftDescription)}
					</DialogDescription>
				</DialogHeader>
				<ul className={styles['list']}>
					{list.rows.map((row) => (
						<TerminalLeftRow key={row.key} row={row} />
					))}
				</ul>
				<DialogFooter>
					{list.rows.length > 1 ? (
						<Button
							className={styles['action']}
							disabled={list.restartAll === null}
							type='button'
							variant='outline'
							onClick={list.restartAll ?? undefined}
						>
							{intl.formatMessage(workbenchMessages.updateTerminalsLeftRestartAll)}
						</Button>
					) : null}
					<Button ref={closeButton} className={styles['action']} type='button' onClick={list.close}>
						{closeLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function TerminalLeftRow({ row }: { readonly row: WorkbenchTerminalLeftRow }): React.ReactNode {
	const intl = useOrchbeeIntl();
	const namesId = React.useId();
	let detail: string | null = null;
	if (row.state === 'restarting') {
		detail = intl.formatMessage(workbenchMessages.updateTerminalsLeftRestarting);
	} else if (row.state === 'failed') {
		detail = intl.formatMessage(workbenchMessages.updateTerminalsLeftRestartFailed);
	} else if (row.agent !== null) {
		detail = `${row.agent.agentLabel} · ${row.agent.status.status}`;
	}
	return (
		<li className={styles['row']} data-terminal-left-row=''>
			<span className={styles['glyph']}>
				{row.agent === null ? (
					<ProductIcon name='terminal' />
				) : (
					<WorkbenchAgentStateGlyph status={row.agent.status} />
				)}
			</span>
			<span className={styles['text']}>
				<span className={styles['names']} id={namesId}>
					<span className={styles['name']}>{row.name}</span>
					<span className={styles['workspace']}>{row.workspaceName}</span>
				</span>
				<span aria-live='polite' className={styles['detail']} data-state={row.state ?? undefined}>
					{detail}
				</span>
			</span>
			<span className={styles['actions']}>
				<Button
					aria-describedby={namesId}
					className={styles['action']}
					size='xs'
					type='button'
					variant='outline'
					onClick={row.goTo}
				>
					{intl.formatMessage(workbenchMessages.updateTerminalsLeftGoTo)}
				</Button>
				<Button
					aria-describedby={namesId}
					className={styles['action']}
					disabled={row.restart === null}
					size='xs'
					type='button'
					variant='outline'
					onClick={row.restart ?? undefined}
				>
					{intl.formatMessage(workbenchMessages.updateTerminalsLeftRestart)}
				</Button>
			</span>
		</li>
	);
}
