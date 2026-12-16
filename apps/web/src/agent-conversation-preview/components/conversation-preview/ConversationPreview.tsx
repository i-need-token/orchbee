import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { TooltipProvider } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { CoverageScan } from '../../CoverageScan';
import type { OpenedTranscript } from '../../OpenedTranscript';
import type { PreviewNotice } from '../../PreviewNotice';
import type { PreviewReadings } from '../../PreviewReadings';
import type { PreviewReplay } from '../../PreviewReplay';
import type { PreviewScenarios } from '../../PreviewScenarios';
import type { PreviewSettings } from '../../PreviewSettings';
import type { TranscriptLibrary } from '../../TranscriptLibrary';
import { PreviewLayout } from './components/preview-layout/PreviewLayout';

interface ConversationPreviewProps {
	readonly library: TranscriptLibrary;
	readonly notice: PreviewNotice;
	readonly opened: OpenedTranscript;
	readonly readings: PreviewReadings;
	readonly replay: PreviewReplay;
	readonly scan: CoverageScan;
	readonly scenarios: PreviewScenarios;
	readonly settings: PreviewSettings;
}

/** The conversation preview page, in the language its switch chooses. */
export function ConversationPreview({
	library,
	notice,
	opened,
	readings,
	replay,
	scan,
	scenarios,
	settings,
}: ConversationPreviewProps): ReactNode {
	const { locale } = useSyncExternalStore(settings.subscribe, settings.state);
	return (
		<OrchbeeI18nProvider locale={locale}>
			<TooltipProvider>
				<PreviewLayout
					library={library}
					notice={notice}
					opened={opened}
					readings={readings}
					replay={replay}
					scan={scan}
					scenarios={scenarios}
					settings={settings}
				/>
			</TooltipProvider>
		</OrchbeeI18nProvider>
	);
}
