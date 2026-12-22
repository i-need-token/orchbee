import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import type { RewindLoss } from '../../../../../agent-conversation-policy';
import type { ConversationActions } from '../../../../agent-conversation-view-ports';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useAgentName } from '../../hooks/useAgentName';
import { RewindDetails } from '../rewind-details/RewindDetails';
import styles from './GoBackButton.module.css';

interface GoBackButtonProps {
	readonly messageId: string;
	readonly goBackTo: ConversationActions['goBackTo'];
}

/** What the person is asked while the question is open, and how their yes went. */
interface Asked {
	readonly going: boolean;
	readonly loss: RewindLoss;
	/** Why it did not go; null where it did not fail. */
	readonly trouble: string | null;
}

const messages = agentConversationPageMessages;

/**
 * The way back to before one of the person's messages, from the message itself. It asks first, in a
 * popup by the message, what goes with that: what came after it, and the files that change back. Once
 * the Agent went back, the message's words are in the input box, which takes the keys.
 */
export function GoBackButton({ goBackTo, messageId }: GoBackButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { focusInput, lostBackTo } = useConversationView();
	const agent = useAgentName();
	const [asked, setAsked] = useState<Asked | null>(null);
	const no = useRef<HTMLButtonElement>(null);
	const going = asked?.going === true;
	const goBack = useMemoizedFn(() => {
		if (asked === null || going) return;
		setAsked({ ...asked, going: true, trouble: null });
		const settle = (said: string | null): void => {
			const failed = intl.formatMessage(messages.goBackFailed);
			setAsked({ ...asked, going: false, trouble: said ?? failed });
		};
		goBackTo(messageId)
			.then((result) => {
				if (result.kind === 'failed') {
					settle(result.reason);
					return;
				}
				setAsked(null);
				focusInput();
			})
			.catch(() => settle(null));
	});
	const label = intl.formatMessage(messages.goBackHere);
	return (
		<Popover
			open={asked !== null}
			onOpenChange={(open) => {
				if (going) return;
				setAsked(open ? { going: false, loss: lostBackTo(messageId), trouble: null } : null);
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger render={<Button aria-label={label} size='icon-xs' variant='ghost' />} />
					}
				>
					<ProductIcon name='discard' />
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
			{asked === null ? null : (
				<PopoverContent align='end' className={styles['popup']} initialFocus={no} side='bottom'>
					<PopoverTitle className={styles['title']}>
						{intl.formatMessage(messages.rewindQuestion)}
					</PopoverTitle>
					<div className={styles['body']}>
						<RewindDetails
							agent={agent}
							loss={asked.loss}
							unnamed={intl.formatMessage(messages.rewindAlone)}
						/>
					</div>
					{asked.trouble === null ? null : (
						<p className={styles['trouble']} role='alert'>
							{asked.trouble}
						</p>
					)}
					<div className={styles['answers']}>
						<Button
							ref={no}
							disabled={going}
							size='sm'
							variant='secondary'
							onClick={() => setAsked(null)}
						>
							{intl.formatMessage(messages.askCancel)}
						</Button>
						<Button disabled={going} size='sm' variant='destructive' onClick={goBack}>
							{going ? intl.formatMessage(messages.goingBack) : label}
						</Button>
					</div>
				</PopoverContent>
			)}
		</Popover>
	);
}
