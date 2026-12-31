import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../../../agent-provider-icon';
import { formatWorkbenchAgentProvider } from '../../../../../../utils/workbench-agent-names';
import { CutName } from '../../../../../cut-name/CutName';
import type { AccountView } from '../../types/account-view';
import styles from './AccountHead.module.css';

interface AccountHeadProps {
	/** What stands beside the title. */
	readonly children: React.ReactNode;
	readonly title: string;
	readonly view: AccountView;
}

/** The first line of an account's section: its Agent's mark, a title, and what a person can do with it. */
export function AccountHead({
	children,
	title,
	view: {
		account: { agent, parts },
		asking,
		onAsk,
		onShow,
		shown,
	},
}: AccountHeadProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const gradientPrefix = React.useId();
	const isAsking = asking?.kind === 'asking';
	const refreshWords = intl.formatMessage(
		isAsking ? workbenchMessages.limitsAsking : workbenchMessages.limitsRefresh,
		{ agent: formatWorkbenchAgentProvider(intl, agent) },
	);
	const showWords = intl.formatMessage(
		shown ? workbenchMessages.limitsHide : workbenchMessages.limitsShow,
	);
	return (
		<div className={styles['root']}>
			<span className={styles['mark']}>
				<AgentProviderIcon agents={[agent]} gradientPrefix={gradientPrefix} />
			</span>
			<span className={styles['title']}>
				<CutName text={title} />
			</span>
			{children}
			<span className={styles['tools']}>
				{onAsk === undefined ? null : (
					<Tooltip>
						<TooltipTrigger
							render={
								<button
									aria-disabled={isAsking || undefined}
									aria-label={refreshWords}
									className={styles['tool']}
									data-asking={isAsking ? '' : undefined}
									data-quiet={isAsking || parts.length === 0 ? undefined : ''}
									type='button'
									onClick={onAsk}
								/>
							}
						>
							<ProductIcon name='refresh' />
						</TooltipTrigger>
						<TooltipContent side='top'>{refreshWords}</TooltipContent>
					</Tooltip>
				)}
				{parts.length === 0 ? null : (
					<Tooltip>
						<TooltipTrigger
							render={
								<button
									aria-label={intl.formatMessage(workbenchMessages.limitsShow)}
									aria-pressed={shown}
									className={styles['tool']}
									type='button'
									onClick={onShow}
								/>
							}
						>
							<ProductIcon name={shown ? 'eye' : 'eye-closed'} />
						</TooltipTrigger>
						<TooltipContent side='top'>{showWords}</TooltipContent>
					</Tooltip>
				)}
			</span>
		</div>
	);
}
