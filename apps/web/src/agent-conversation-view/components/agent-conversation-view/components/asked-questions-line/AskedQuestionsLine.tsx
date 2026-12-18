import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { withoutDirectionControls, type AskedRow } from '../../../../../agent-conversation-policy';
import { useAgentName } from '../../hooks/useAgentName';
import { firstMarkdownLine } from '../../utils/conversation-format';
import styles from './AskedQuestionsLine.module.css';

interface AskedQuestionsLineProps {
	readonly row: AskedRow;
}

const messages = agentConversationRequestsMessages;

/**
 * Questions the Agent asked where it asked them, without stopping to wait: a line that says so, then
 * each question and the names of its options. They are answered from the dock.
 */
export function AskedQuestionsLine({ row }: AskedQuestionsLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const agent = useAgentName();
	return (
		<div className={styles['root']}>
			<div className={styles['line']}>
				<ProductIcon name='question' size='menu-leading' />
				<span className={styles['title']}>
					{intl.formatMessage(messages.askedTitle, { agent })}
				</span>
			</div>
			<ul className={styles['questions']}>
				{row.asked.questions.map((question) => (
					<li key={question.id} className={styles['question']}>
						<span className={styles['text']}>
							{withoutDirectionControls(firstMarkdownLine(question.title))}
						</span>
						{question.options.length === 0 ? null : (
							<span className={styles['options']}>
								{intl.formatMessage(messages.askedOptions, {
									options: intl.formatList(
										question.options.map((option) => withoutDirectionControls(option.label)),
										{ type: 'disjunction' },
									),
								})}
							</span>
						)}
					</li>
				))}
			</ul>
		</div>
	);
}
