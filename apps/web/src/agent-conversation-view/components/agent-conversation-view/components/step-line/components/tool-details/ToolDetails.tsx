import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { StepRow } from '../../../../../../conversation-rows';
import { OutputLines } from '../../../output-lines/OutputLines';
import styles from './ToolDetails.module.css';

interface ToolDetailsProps {
	readonly row: StepRow;
}

/** What a step that ran no command and changed no file was given and gave back, or its plan. */
export function ToolDetails({ row }: ToolDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { step } = row;
	if (step.plan !== null) {
		return (
			<ul className={styles['plan']}>
				{step.plan.map((entry, index) => (
					// A plan's entries keep their order and have no identity of their own.
					<li key={index} className={styles['entry']} data-status={entry.status}>
						<ProductIcon name={entry.status === 'completed' ? 'check' : 'circle-outline'} />
						<span>{entry.text}</span>
					</li>
				))}
			</ul>
		);
	}
	return (
		<div className={styles['root']}>
			{step.input === null ? null : (
				<section className={styles['section']}>
					<h4 className={styles['heading']}>
						{intl.formatMessage(agentConversationMessages.input)}
					</h4>
					<div className={styles['box']}>
						<OutputLines part='input' row={row} tail={false} terminal={false} text={step.input} />
					</div>
				</section>
			)}
			{step.output === null ? null : (
				<section className={styles['section']}>
					<h4 className={styles['heading']}>
						{intl.formatMessage(agentConversationMessages.output)}
					</h4>
					<div className={styles['box']}>
						<OutputLines part='output' row={row} tail={false} terminal={false} text={step.output} />
					</div>
				</section>
			)}
		</div>
	);
}
