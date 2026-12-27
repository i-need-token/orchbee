import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { CSSProperties, ReactNode } from 'react';

import type { ConversationContextUse } from '../../../../../../../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../../../../../../../agent-conversation-policy';
import { tokenCount } from '../../../../../../../../utils/conversation-format';
import { contextRoom } from '../../../../utils/usage-labels';
import styles from './ContextDetails.module.css';

/** What the person can do about the conversation's context. */
export interface ContextDetailsActions {
	/** Has the Agent compact what came before; null where the view cannot ask it to. */
	readonly onCompact: (() => void) | null;
	/** Whether the Agent takes that now. */
	readonly canCompact: boolean;
	/** Has the Agent show what fills its context, part by part; null where it has no such page now. */
	readonly onDetails: (() => void) | null;
}

interface ContextDetailsProps extends ContextDetailsActions {
	/** The Agent's name, as what it does by itself names it. */
	readonly agent: string;
	readonly context: ConversationContextUse;
}

const messages = agentConversationComposerMessages;

/**
 * How much of its context the conversation takes: a bar of the room it has until the Agent compacts
 * it, with what is used and what is left at its ends, when that happens by itself, and the way to have
 * it done now. Where the Agent does not tell how much room there is, only what is used.
 */
export function ContextDetails({
	agent,
	canCompact,
	context,
	onCompact,
	onDetails,
}: ContextDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { compactsAt, size } = context;
	const room = contextRoom(context);
	const used =
		size.kind === 'counted'
			? intl.formatMessage(messages.usageUsed, { used: tokenCount(size.tokens) })
			: null;
	let then = intl.formatMessage(messages.usageCompactsWhenFull, { agent });
	if (size.kind === 'compacted') then = intl.formatMessage(messages.usageCompacted);
	else if (room !== null && compactsAt !== null) {
		then =
			room.left === 0
				? intl.formatMessage(messages.usageCompactsNext, { agent })
				: intl.formatMessage(messages.usageCompactsAt, { agent, at: tokenCount(compactsAt) });
	}
	return (
		<div
			className={styles['root']}
			data-warning={
				room !== null && room.share >= CONVERSATION_LIMITS.contextWarning ? '' : undefined
			}
		>
			<div className={styles['head']}>
				<span className={styles['title']}>{intl.formatMessage(messages.usageContext)}</span>
				<span className={styles['share']}>
					{room === null ? used : intl.formatNumber(room.share, { style: 'percent' })}
				</span>
			</div>
			{room === null ? null : (
				<div>
					<div aria-hidden className={styles['bar']}>
						<span
							className={styles['taken']}
							style={
								{
									'--ob-comp-agent-conversation-context-share': `${String(room.share * 100)}%`,
								} satisfies CSSProperties
							}
						/>
					</div>
					<div className={styles['ends']}>
						<span>{used}</span>
						<span>{intl.formatMessage(messages.usageLeft, { left: tokenCount(room.left) })}</span>
					</div>
				</div>
			)}
			<p className={styles['then']}>{then}</p>
			{onCompact === null && onDetails === null ? null : (
				<div className={styles['actions']}>
					{onCompact === null ? null : (
						<Button
							disabled={!canCompact || size.kind === 'compacted'}
							size='sm'
							type='button'
							variant='secondary'
							onClick={onCompact}
						>
							{intl.formatMessage(messages.usageCompactNow)}
						</Button>
					)}
					{onDetails === null ? null : (
						<Button size='sm' type='button' variant='ghost' onClick={onDetails}>
							{intl.formatMessage(messages.usageContextDetails)}
						</Button>
					)}
				</div>
			)}
		</div>
	);
}
