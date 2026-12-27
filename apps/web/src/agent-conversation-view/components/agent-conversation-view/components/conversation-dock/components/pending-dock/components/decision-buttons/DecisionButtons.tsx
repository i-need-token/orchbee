import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ApprovalOption } from '../../../../../../../../../agent-conversation-model';
import { declines, type OptionWording } from '../../../../../../utils/option-wording';
import { BusyIcon } from '../../../../../busy-icon/BusyIcon';
import type { Decision } from '../../utils/decisionOf';
import styles from './DecisionButtons.module.css';

interface DecisionButtonsProps {
	readonly decision: Decision;
	/** Each option in Orchbee's words, or null to keep the Agent's alone. */
	readonly wording: (option: ApprovalOption) => OptionWording | null;
	/** The Agent's name, which an option that writes to its settings names. */
	readonly agent: string;
	/** The option focus lands on first, as the cursor in the Agent's terminal. */
	readonly landing: string | null;
	/** Whether an answer is on its way, which no other may then follow. */
	readonly busy: boolean;
	/** The option whose answer is on its way; null for none. */
	readonly chosen: string | null;
	readonly onChoose: (option: ApprovalOption) => void;
}

const messages = agentConversationRequestsMessages;

/** What a way that does more than the two buttons is told apart by. */
function optionIcon({ kind, writesAgentConfig }: ApprovalOption): ProductIconName {
	if (kind === 'reject-with-feedback') return 'edit';
	if (kind.startsWith('reject')) return 'exclude';
	return writesAgentConfig ? 'settings' : 'check';
}

/**
 * The no and the yes of an approval, at the end of its card where a message is sent from, and in a
 * menu beside the yes what holds for longer than this once. An option that writes to the Agent's
 * settings says so.
 */
export function DecisionButtons({
	agent,
	busy,
	chosen,
	decision: { more, no, yes },
	landing,
	onChoose,
	wording,
}: DecisionButtonsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const words = (option: ApprovalOption): string => {
		const worded = wording(option);
		return worded === null ? option.original : intl.formatMessage(worded.message, worded.values);
	};
	const button = (option: ApprovalOption, variant: 'default' | 'secondary'): ReactNode => (
		<Button
			className={styles['answer']}
			data-landing={option.id === landing || (option === yes && landing !== no.id) ? '' : undefined}
			disabled={busy}
			size='sm'
			type='button'
			variant={variant}
			onClick={() => onChoose(option)}
		>
			{busy && chosen === option.id ? <BusyIcon /> : null}
			{words(option)}
		</Button>
	);
	const item = (option: ApprovalOption): ReactNode => {
		const worded = wording(option);
		return (
			<DropdownMenuItem key={option.id} onClick={() => onChoose(option)}>
				<ProductIcon name={optionIcon(option)} size='menu-leading' />
				<span className={styles['option']}>
					<span>{words(option)}</span>
					{worded === null || worded.whole || option.original === '' ? null : (
						<span className={styles['note']}>{option.original}</span>
					)}
					{option.writesAgentConfig ? (
						<span className={styles['note']}>
							{intl.formatMessage(messages.writesSettings, { agent })}
						</span>
					) : null}
				</span>
			</DropdownMenuItem>
		);
	};
	const allowing = more.filter((option) => !declines(option));
	const declining = more.filter(declines);
	const others = intl.formatMessage(messages.moreOptions);
	return (
		<>
			{button(no, 'secondary')}
			<span className={styles['yes']}>
				{button(yes, 'default')}
				{more.length === 0 ? null : (
					<DropdownMenu>
						<Tooltip>
							<TooltipTrigger
								render={
									<DropdownMenuTrigger
										render={
											<Button aria-label={others} disabled={busy} size='icon-sm' type='button' />
										}
									/>
								}
							>
								<ProductIcon name='chevron-down' />
							</TooltipTrigger>
							<TooltipContent>{others}</TooltipContent>
						</Tooltip>
						<DropdownMenuContent align='end' side='top'>
							{allowing.map(item)}
							{allowing.length > 0 && declining.length > 0 ? <DropdownMenuSeparator /> : null}
							{declining.map(item)}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</span>
		</>
	);
}
