import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type * as React from 'react';

import type { ConversationWay } from '../../../../../../../../../../../agent-conversation-view';
import { ConversationBusyIcon } from '../../../conversation-busy-icon/ConversationBusyIcon';
import styles from './ConversationWayButton.module.css';

interface ConversationWayButtonProps {
	readonly icon: ProductIconName;
	/** What the way does, which its tooltip and accessible name say. */
	readonly label: string;
	readonly way: ConversationWay;
}

/**
 * A way to another conversation of the Agent's among the header's actions, named by its tooltip.
 * While the Agent takes it, its icon turns into the spinner; one that cannot be taken now keeps its
 * place, greyed, and its name says why.
 */
export function ConversationWayButton({
	icon,
	label,
	way,
}: ConversationWayButtonProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { held, underWay } = way;
	const name =
		held === null
			? label
			: intl.formatMessage(agentConversationNavigationMessages.actionHeld, {
					action: label,
					reason: held,
				});
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-disabled={held === null ? undefined : true}
						aria-label={name}
						className={styles['root']}
						size='icon-xs'
						variant='ghost'
						onClick={held === null ? () => way.take() : undefined}
					/>
				}
			>
				{underWay ? <ConversationBusyIcon /> : <ProductIcon name={icon} />}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{name}</TooltipContent>
		</Tooltip>
	);
}
