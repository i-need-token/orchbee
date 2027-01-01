import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import type { LimitsAsking } from '../../types/workbench-limits';
import { formatWorkbenchAgentProvider } from '../../utils/workbench-agent-names';
import styles from './LimitRefresh.module.css';

interface LimitRefreshProps {
	readonly agent: string;
	/** What became of the last press. */
	readonly asking: LimitsAsking | undefined;
	/**
	 * Whether it waits until the person points at the account, whose element has `data-limits-of`, as
	 * there are numbers to see of it.
	 */
	readonly quiet: boolean;
	readonly onAsk: () => void;
}

/** Has the Agent's own command say once what an account may still use. */
export function LimitRefresh({ agent, asking, onAsk, quiet }: LimitRefreshProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const isAsking = asking?.kind === 'asking';
	const words = intl.formatMessage(
		isAsking ? workbenchMessages.limitsAsking : workbenchMessages.limitsRefresh,
		{ agent: formatWorkbenchAgentProvider(intl, agent) },
	);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-disabled={isAsking || undefined}
						aria-label={words}
						className={styles['root']}
						data-asking={isAsking ? '' : undefined}
						data-quiet={isAsking || !quiet ? undefined : ''}
						type='button'
						onClick={onAsk}
					/>
				}
			>
				<ProductIcon name='refresh' />
			</TooltipTrigger>
			<TooltipContent side='top'>{words}</TooltipContent>
		</Tooltip>
	);
}
