import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './RequestPager.module.css';

interface RequestPagerProps {
	/** Which requests it turns through, by which the dock finds it again once it turned. */
	readonly of: 'asked' | 'waiting';
	/** Which of the requests shows, from 0. */
	readonly index: number;
	readonly count: number;
	/** Says which of how many shows, to a screen reader. */
	readonly text: string;
	readonly onPage: (index: number) => void;
}

/** Which of several requests shows, with icon buttons to the one before and after. */
export function RequestPager({ count, index, of, onPage, text }: RequestPagerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const previous = intl.formatMessage(agentConversationRequestsMessages.previous);
	const next = intl.formatMessage(agentConversationRequestsMessages.next);
	return (
		<div className={styles['pager']} data-pager-of={of}>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={previous}
							data-pager='previous'
							disabled={index === 0}
							size='icon-xs'
							type='button'
							variant='ghost'
							onClick={() => onPage(index - 1)}
						>
							<ProductIcon name='arrow-left' />
						</Button>
					}
				/>
				<TooltipContent>{previous}</TooltipContent>
			</Tooltip>
			<span aria-label={text} className={styles['count']} role='img'>
				{intl.formatMessage(agentConversationRequestsMessages.questionPosition, {
					count,
					index: index + 1,
				})}
			</span>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={next}
							data-pager='next'
							disabled={index >= count - 1}
							size='icon-xs'
							type='button'
							variant='ghost'
							onClick={() => onPage(index + 1)}
						>
							<ProductIcon name='arrow-right' />
						</Button>
					}
				/>
				<TooltipContent>{next}</TooltipContent>
			</Tooltip>
		</div>
	);
}
