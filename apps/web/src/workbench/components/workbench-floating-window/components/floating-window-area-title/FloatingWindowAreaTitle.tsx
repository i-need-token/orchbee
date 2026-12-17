import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { useWorkbenchTabIcons } from '../../../../hooks/useWorkbenchTabIcons';
import { useWorkbenchUnsavedTabs } from '../../../../hooks/useWorkbenchUnsavedTabs';
import type { WorkbenchTerminalContext } from '../../../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentStatusView } from '../../../../utils/formatWorkbenchAgentStatus';
import type { FloatingAreaSummary } from '../../utils/floatingAreaSummary';
import styles from './FloatingWindowAreaTitle.module.css';

interface FloatingWindowAreaTitleProps {
	/** The state of the Agent in the terminal it shows. */
	readonly agentStatus: WorkbenchAgentStatusView | undefined;
	readonly context: WorkbenchTerminalContext;
	/** How many contents the window holds. */
	readonly count: number;
	/** The Tabs whose file the next one opened for a look replaces, whose name is in italics. */
	readonly previewTabs: ReadonlySet<string> | undefined;
	readonly summary: FloatingAreaSummary;
	readonly tabIdentityIcons: ReadonlyMap<string, React.ReactNode> | undefined;
	/** The file contents with unsaved text, this window's or another's. */
	readonly unsavedContents: ReadonlySet<string> | undefined;
}

/**
 * Picture-in-picture's title while it shows a Tab of the window's Area: what that Tab shows, how many
 * contents the window holds where there are more, and the state of the Agent in the terminal, with
 * room at its end for the controls that show over it.
 */
export function FloatingWindowAreaTitle({
	agentStatus,
	context,
	count,
	previewTabs,
	summary,
	tabIdentityIcons,
	unsavedContents,
}: FloatingWindowAreaTitleProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { panelWorkspaceStore } = context;
	const icons = useWorkbenchTabIcons(panelWorkspaceStore, tabIdentityIcons);
	const unsaved = useWorkbenchUnsavedTabs(panelWorkspaceStore, unsavedContents);
	const { name, tabId } = summary;
	const icon = tabId === null ? undefined : icons?.get(tabId);
	return (
		<div className={styles['root']} data-slot='workbench-floating-window-title'>
			<span className={styles['icon']}>{icon ?? <ProductIcon name='terminal' />}</span>
			<span
				className={styles['name']}
				data-preview={(tabId !== null && previewTabs?.has(tabId) === true) || undefined}
			>
				{name}
			</span>
			{count > 1 ? (
				<span className={styles['count']}>
					{intl.formatMessage(workbenchMessages.floatingWindowPipCount, { count })}
				</span>
			) : null}
			{tabId !== null && unsaved?.has(tabId) === true ? (
				<span className={styles['icon']}>
					<ProductIcon name='unsaved' />
				</span>
			) : null}
			{agentStatus === undefined ? null : (
				<AgentStateGlyph alignment='start' status={agentStatus} />
			)}
		</div>
	);
}
