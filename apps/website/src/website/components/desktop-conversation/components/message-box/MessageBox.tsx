import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { cueOf, stillOf, trackOf } from '../../../figure/figure-attributes';
import type { Changing, Cue } from '../../../figure/tellStory';
import { ProductIcon } from '../../../product-icon/ProductIcon';
import type { AgentState } from '../../../state-glyph/StateGlyph';
import styles from './MessageBox.module.css';

// The one Agent the product shows as a conversation, and the model the drawings have it use.
const AGENT = 'Antigravity CLI';
const MODEL = 'Gemini 4 Carbon';

/** What the box follows: the Agent's `state`, and how much of its context the conversation takes, from 0
 * to 1, once the Agent has said so (`contextCue`). */
export interface DesktopMessageBox {
	readonly state: Changing<AgentState>;
	readonly context: number;
	readonly contextCue?: Cue | undefined;
}

const messages = agentConversationComposerMessages;

/** The box under a conversation in which the person writes to its Agent, empty: what a message does now,
 * and in the line under it the button that adds a file, the Agent's mode, its context, its model, and the
 * button that sends, which stops the Agent while it works. */
export function MessageBox({ state, context, contextCue }: DesktopMessageBox): ReactElement {
	const { formatMessage: t, formatNumber } = useOrchbeeIntl();
	return (
		<div className={styles['box']} data-state={stillOf(state)} data-states={trackOf(state)}>
			<span className={styles['text']}>
				<span className={styles['working']}>{t(messages.placeholderAfterTurn)}</span>
				<span className={styles['resting']}>{t(messages.placeholderIdle, { agent: AGENT })}</span>
			</span>
			<span className={styles['foot']}>
				<span className={styles['add']}>
					<ProductIcon name='add' />
				</span>
				<Control label={t(messages.controlAgentDefaultModeName)} />
				<span className={styles['end']}>
					<span className={styles['context']} data-cut='' data-cue={cueOf(contextCue)}>
						<ContextRing share={context} />
						{formatNumber(context, { style: 'percent' })}
					</span>
					<Control
						label={t(messages.controlModelEffort, {
							model: MODEL,
							effort: t(messages.effortHigh),
						})}
					/>
				</span>
				<span className={styles['send']}>
					<span className={styles['working']}>
						<ProductIcon name='stop' />
					</span>
					<span className={styles['resting']}>
						<ProductIcon name='arrow-up' />
					</span>
				</span>
			</span>
		</div>
	);
}

/** A quiet button of the box's line, which opens the values its setting can take. */
function Control({ label }: { label: string }): ReactElement {
	return (
		<span className={styles['control']}>
			{label}
			<span className={styles['chevron']}>
				<ProductIcon name='chevron-down' size='disclosure' />
			</span>
		</span>
	);
}

/** A ring that fills from its top, clockwise, as a conversation takes its room. */
function ContextRing({ share }: { share: number }): ReactElement {
	return (
		<svg className={styles['ring']} viewBox='0 0 16 16' aria-hidden='true'>
			<circle className={styles['room']} cx='8' cy='8' r='6' />
			<circle
				className={styles['taken']}
				cx='8'
				cy='8'
				r='6'
				pathLength='1'
				strokeDasharray={`${String(share)} 1`}
				transform='rotate(-90 8 8)'
			/>
		</svg>
	);
}
