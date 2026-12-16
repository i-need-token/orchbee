import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { CoverageScan } from '../../../../CoverageScan';
import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { PreviewNotice } from '../../../../PreviewNotice';
import type { PreviewReadings } from '../../../../PreviewReadings';
import type { PreviewReplay } from '../../../../PreviewReplay';
import type { PreviewScenarios } from '../../../../PreviewScenarios';
import type { PreviewSettings } from '../../../../PreviewSettings';
import type { TranscriptLibrary } from '../../../../TranscriptLibrary';
import { ConversationPane } from '../conversation-pane/ConversationPane';
import { CoveragePanel } from '../coverage-panel/CoveragePanel';
import { PreviewHeader } from '../preview-header/PreviewHeader';
import { PreviewSwitches } from '../preview-switches/PreviewSwitches';
import { ReadingsPanel } from '../readings-panel/ReadingsPanel';
import { ReplayPanel } from '../replay-panel/ReplayPanel';
import { ScenarioPanel } from '../scenario-panel/ScenarioPanel';
import { TranscriptList } from '../transcript-list/TranscriptList';
import styles from './PreviewLayout.module.css';

interface PreviewLayoutProps {
	readonly library: TranscriptLibrary;
	readonly notice: PreviewNotice;
	readonly opened: OpenedTranscript;
	readonly readings: PreviewReadings;
	readonly replay: PreviewReplay;
	readonly scan: CoverageScan;
	readonly scenarios: PreviewScenarios;
	readonly settings: PreviewSettings;
}

/**
 * The page: what to pick above, the conversations on the left, the chosen one, then the switches,
 * the scenarios, the replay, readings and coverage.
 */
export function PreviewLayout({
	library,
	notice,
	opened,
	readings,
	replay,
	scan,
	scenarios,
	settings,
}: PreviewLayoutProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<title>{intl.formatMessage(agentConversationPreviewMessages.title)}</title>
			<PreviewHeader library={library} />
			<div className={styles['body']}>
				<TranscriptList library={library} opened={opened} />
				<ConversationPane
					notice={notice}
					opened={opened}
					replay={replay}
					scenarios={scenarios}
					settings={settings}
				/>
				<aside className={styles['side']}>
					<PreviewSwitches settings={settings} />
					<ScenarioPanel scenarios={scenarios} />
					<ReplayPanel opened={opened} replay={replay} />
					<ReadingsPanel readings={readings} />
					<CoveragePanel library={library} opened={opened} scan={scan} />
				</aside>
			</div>
		</div>
	);
}
