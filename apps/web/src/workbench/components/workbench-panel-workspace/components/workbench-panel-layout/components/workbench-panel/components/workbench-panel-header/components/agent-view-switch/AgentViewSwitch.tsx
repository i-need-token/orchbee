import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type * as React from 'react';

import type { WorkbenchAgentPanelView } from '../../../../../../../../../../../workbench-layout-storage';
import styles from './AgentViewSwitch.module.css';

interface AgentViewSwitchProps {
	/** What the Panel shows now. */
	readonly shown: WorkbenchAgentPanelView;
	readonly onShow: (view: WorkbenchAgentPanelView) => void;
}

/**
 * The Panel's choice between its Agent's conversation and its terminal, side by side with the shown
 * one filled. Either way the terminal keeps running; only what the Panel shows changes.
 */
export function AgentViewSwitch({ onShow, shown }: AgentViewSwitchProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const options = [
		{ label: intl.formatMessage(workbenchMessages.agentViewConversation), view: 'conversation' },
		{ label: intl.formatMessage(workbenchMessages.agentViewTerminal), view: 'terminal' },
	] as const;
	return (
		<div
			aria-label={intl.formatMessage(workbenchMessages.agentViewLabel)}
			className={styles['root']}
			data-slot='workbench-panel-agent-view'
			role='group'
		>
			{options.map((option) => (
				<button
					key={option.view}
					aria-pressed={option.view === shown}
					className={styles['option']}
					type='button'
					onClick={() => onShow(option.view)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}
