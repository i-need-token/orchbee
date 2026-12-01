import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { ViewSectionTool } from '../../../view-section';
import type { OpenEditorsHost } from '../../types/open-editors-host';

interface OpenEditorsToolsProps {
	/** Null outside a Workspace, which has no tabs to act on. */
	readonly host: OpenEditorsHost | null;
}

/** VS Code's title actions of its open editors. */
export function OpenEditorsTools({ host }: OpenEditorsToolsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<>
			<ViewSectionTool
				disabled={host === null}
				icon='new-file'
				label={intl.formatMessage(fileOverlayMessages.newUntitledFile)}
				onPress={() => host?.newUntitledFile()}
			/>
			<ViewSectionTool
				disabled={host === null}
				icon='save-all'
				label={intl.formatMessage(fileOverlayMessages.saveAll)}
				onPress={() => host?.saveAll()}
			/>
			<ViewSectionTool
				disabled={host === null}
				icon='close-all'
				label={intl.formatMessage(fileOverlayMessages.closeAllEditors)}
				onPress={() => host?.closeAll()}
			/>
		</>
	);
}
