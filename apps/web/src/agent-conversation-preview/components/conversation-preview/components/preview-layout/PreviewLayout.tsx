import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { PreviewReadings } from '../../../../PreviewReadings';
import type { PreviewSettings } from '../../../../PreviewSettings';
import type { TranscriptLibrary } from '../../../../TranscriptLibrary';
import { ConversationPane } from '../conversation-pane/ConversationPane';
import { PreviewHeader } from '../preview-header/PreviewHeader';
import { PreviewSwitches } from '../preview-switches/PreviewSwitches';
import { ReadingsPanel } from '../readings-panel/ReadingsPanel';
import { TranscriptList } from '../transcript-list/TranscriptList';
import styles from './PreviewLayout.module.css';

interface PreviewLayoutProps {
	readonly library: TranscriptLibrary;
	readonly opened: OpenedTranscript;
	readonly readings: PreviewReadings;
	readonly settings: PreviewSettings;
}

/** The page: what to pick above, the conversations on the left, the chosen one, then the switches and readings. */
export function PreviewLayout({
	library,
	opened,
	readings,
	settings,
}: PreviewLayoutProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<title>{intl.formatMessage(agentConversationPreviewMessages.title)}</title>
			<PreviewHeader library={library} />
			<div className={styles['body']}>
				<TranscriptList library={library} opened={opened} />
				<ConversationPane opened={opened} settings={settings} />
				<aside className={styles['side']}>
					<PreviewSwitches settings={settings} />
					<ReadingsPanel readings={readings} />
				</aside>
			</div>
		</div>
	);
}
