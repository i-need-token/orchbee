import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { ConversationPlan } from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	textAtHand,
	withoutDirectionControls,
	type PlanRow,
} from '../../../../../agent-conversation-policy';
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { useConversationView } from '../../contexts/conversation-view-context';
import { CopyButton } from '../copy-button/CopyButton';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import styles from './PlanCard.module.css';

interface PlanCardProps {
	readonly row: PlanRow;
}

const messages = agentConversationRequestsMessages;

const SETTLED: Readonly<
	Record<Exclude<NonNullable<ConversationPlan['review']>, 'awaiting'>, MessageDescriptor>
> = {
	approved: messages.planApproved,
	rejected: messages.planRejected,
	superseded: messages.planSuperseded,
};

interface PlanFileButtonProps {
	readonly path: string;
}

/**
 * A button that opens the file a plan is kept in, where the source can open files, with why it did
 * not open beside it after it failed.
 */
function PlanFileButton({ path }: PlanFileButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { openFile } = useConversationView().actions;
	const [failure, setFailure] = useState<string | null>(null);
	if (openFile === undefined) return null;
	const label = intl.formatMessage(messages.planOpenFile);
	const failed = (reason: string | null): void => {
		setFailure(
			reason === null
				? intl.formatMessage(messages.planOpenFailedPlain)
				: intl.formatMessage(messages.planOpenFailed, { reason }),
		);
	};
	const open = (): void => {
		setFailure(null);
		void openFile(path, null).then(
			(result) => {
				if (result.kind === 'failed') failed(result.reason);
			},
			() => failed(null),
		);
	};
	return (
		<>
			<Tooltip>
				<TooltipTrigger
					render={<Button aria-label={label} size='icon-xs' variant='ghost' onClick={open} />}
				>
					<ProductIcon name='go-to-file' />
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
			<span className={styles['failure']} role='status'>
				{failure}
			</span>
		</>
	);
}

/**
 * A plan the Agent wrote, in a card of its own: titled "Plan" or by the name the Agent has for it,
 * under the hexagon of what waits for the person while it does, with what came of it at its end once
 * it is settled, a way to open the file it is kept in where it is one, and the plan laid out as
 * Markdown, folded to its first lines until someone shows all of it.
 */
export function PlanCard({ row }: PlanCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { plan } = row;
	return (
		<section className={styles['card']}>
			<header className={styles['header']}>
				{plan.review === 'awaiting' ? (
					<span
						aria-label={intl.formatMessage(messages.planAwaiting)}
						className={styles['sign']}
						role='img'
					>
						<AgentStateGlyph status={{ shape: 'hex', tone: 'attention' }} />
					</span>
				) : (
					<span className={styles['sign']}>
						<ProductIcon name='checklist' size='menu-leading' />
					</span>
				)}
				<h3 className={styles['title']} dir='auto'>
					{plan.name === null
						? intl.formatMessage(messages.planTitle)
						: withoutDirectionControls(plan.name)}
				</h3>
				<div className={styles['actions']}>
					<span className={styles['copy']}>
						<CopyButton
							label={intl.formatMessage(messages.planCopy)}
							text={() => textAtHand(plan.text)}
						/>
					</span>
					{plan.review === null || plan.review === 'awaiting' ? null : (
						<span className={styles['state']}>{intl.formatMessage(SETTLED[plan.review])}</span>
					)}
					{plan.path === null ? null : <PlanFileButton path={plan.path} />}
				</div>
			</header>
			<div className={styles['body']}>
				<FoldedMarkdown
					lines={CONVERSATION_LIMITS.messageLines}
					part='plan'
					row={row}
					text={plan.text}
				/>
			</div>
		</section>
	);
}
