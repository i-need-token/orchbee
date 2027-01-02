import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import type { WorkbenchAgentPanelView } from '../../../../../../../../../workbench-layout-storage';
import styles from './AgentViewSwitch.module.css';

interface AgentViewSwitchProps {
	/** Icons stand for the words, where these would leave the header's title no room. */
	readonly compact: boolean;
	/** What shows now. */
	readonly shown: WorkbenchAgentPanelView;
	readonly onShow: (view: WorkbenchAgentPanelView) => void;
}

/**
 * The choice between an Agent's conversation and its terminal, side by side with the shown one filled,
 * in the header of the Panel or of the child terminal the Agent runs in. Either way the terminal keeps
 * running; only what shows in its place changes.
 */
export function AgentViewSwitch({ compact, onShow, shown }: AgentViewSwitchProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const options = [
		{
			icon: 'conversation',
			label: intl.formatMessage(workbenchMessages.agentViewConversation),
			view: 'conversation',
		},
		{
			icon: 'terminal',
			label: intl.formatMessage(workbenchMessages.agentViewTerminal),
			view: 'terminal',
		},
	] as const;
	return (
		<div
			aria-label={intl.formatMessage(workbenchMessages.agentViewLabel)}
			className={styles['root']}
			data-slot='workbench-panel-agent-view'
			role='group'
		>
			{options.map((option) => (
				<Tooltip key={option.view} disabled={!compact}>
					<TooltipTrigger
						render={
							<button
								aria-label={compact ? option.label : undefined}
								aria-pressed={option.view === shown}
								className={styles['option']}
								data-compact={compact || undefined}
								type='button'
								onClick={() => onShow(option.view)}
							/>
						}
					>
						{compact ? <ProductIcon name={option.icon} /> : option.label}
					</TooltipTrigger>
					<TooltipContent side='bottom'>{option.label}</TooltipContent>
				</Tooltip>
			))}
		</div>
	);
}
