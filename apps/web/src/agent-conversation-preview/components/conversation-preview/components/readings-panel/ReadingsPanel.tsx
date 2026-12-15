import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { useCopyFeedback } from '../../../../../agent-conversation-view';
import type { PreviewReadings } from '../../../../PreviewReadings';
import styles from './ReadingsPanel.module.css';
import { readingLines } from './utils/readingLines';

const COPY_LABELS = {
	copied: agentConversationPreviewMessages.copied,
	failed: agentConversationPreviewMessages.copyFailed,
	idle: agentConversationPreviewMessages.copyReadings,
} as const;

interface ReadingsPanelProps {
	readonly readings: PreviewReadings;
}

/** The page's performance readings, which count from zero again on request and copy as text. */
export function ReadingsPanel({ readings }: ReadingsPanelProps): ReactNode {
	const intl = useOrchbeeIntl();
	const snapshot = useSyncExternalStore(readings.subscribe, readings.snapshot);
	const { copy, state } = useCopyFeedback();
	const messages = agentConversationPreviewMessages;
	const title = intl.formatMessage(messages.readingsTitle);
	const lines = readingLines(intl, snapshot);
	return (
		<section aria-label={title} className={styles['root']}>
			<h2 className={styles['title']}>{title}</h2>
			<ul className={styles['lines']}>
				{lines.map((line) => (
					<li key={line}>{line}</li>
				))}
			</ul>
			<div className={styles['actions']}>
				<Button size='xs' type='button' variant='outline' onClick={() => readings.reset()}>
					{intl.formatMessage(messages.reset)}
				</Button>
				<Button
					size='xs'
					type='button'
					variant='outline'
					onClick={() => copy([title, ...lines].join('\n'))}
				>
					{intl.formatMessage(COPY_LABELS[state])}
				</Button>
			</div>
		</section>
	);
}
