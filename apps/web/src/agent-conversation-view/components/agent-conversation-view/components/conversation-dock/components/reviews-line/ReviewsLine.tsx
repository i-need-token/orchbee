import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { DockLine } from '../dock-line/DockLine';

interface ReviewsLineProps {
	/** How many files wait for the person to approve them or not. */
	readonly count: number;
	readonly onOpen: () => void;
}

/** The files the Agent wrote for the person to review before it goes on, and the way to them. */
export function ReviewsLine({ count, onOpen }: ReviewsLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<DockLine
			actions={
				<Button size='xs' variant='secondary' onClick={onOpen}>
					{intl.formatMessage(agentConversationPageMessages.reviewsOpen)}
				</Button>
			}
			icon={<ProductIcon name='eye' />}
		>
			{intl.formatMessage(agentConversationPageMessages.reviews, { count })}
		</DockLine>
	);
}
