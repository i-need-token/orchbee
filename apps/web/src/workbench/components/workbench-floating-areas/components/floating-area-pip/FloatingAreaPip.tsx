import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchTerminalContext } from '../../../../model/WorkbenchProjectWorkspaceRuntime';
import styles from './FloatingAreaPip.module.css';
import { floatingAreaSummary } from './utils/floatingAreaSummary';

interface FloatingAreaPipProps {
	readonly context: WorkbenchTerminalContext;
	readonly onClose: () => void;
	readonly onRestore: () => void;
}

/**
 * A floating window shrunk to picture in picture: a card that names what the window shows, how many
 * contents it holds and, for a file, its path. A click restores the window; hovered, the card shows
 * restore and close, whose name counts what closes with the window.
 */
export function FloatingAreaPip({
	context,
	onClose,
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
	const several = summary.count > 1;
	return (
		<section
			aria-label={intl.formatMessage(workbenchMessages.floatingWindowLabel)}
			className={styles['root']}
			data-slot='workbench-floating-pip'
			data-terminal-context-id={context.terminalContextId}
		>
			<button
				aria-label={intl.formatMessage(workbenchMessages.floatingWindowRestorePip, {
					name: summary.name,
				})}
				className={styles['restore']}
				onClick={onRestore}
				type='button'
			>
				<span className={styles['title']}>
					<span className={styles['name']}>{summary.name}</span>
					{several ? (
						<span className={styles['count']}>
							{intl.formatMessage(workbenchMessages.floatingWindowPipCount, {
								count: summary.count,
							})}
						</span>
					) : null}
				</span>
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
