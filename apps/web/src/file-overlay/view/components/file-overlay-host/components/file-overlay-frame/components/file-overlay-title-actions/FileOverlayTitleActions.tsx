import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	useFileOverlayHostCommands,
	useFileOverlayHostShortcutLabels,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { FileTabTitleActions } from './components/file-tab-title-actions/FileTabTitleActions';
import { TitleActionButton } from './components/title-action-button/TitleActionButton';
import styles from './FileOverlayTitleActions.module.css';

/**
 * The end of the tab row. As VS Code's editor title, it has the active tab's title actions, then,
 * past a divider, the overlay's own, as VS Code's modal editor ends with them: Expand, or Restore
 * while the tier is full, then Close, which closes every tab.
 */
export function FileOverlayTitleActions(): ReactNode {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const shortcutLabels = useFileOverlayHostShortcutLabels();
	const full = useFileOverlayHostStore((state) => state.mode.tier === 'full');
	return (
		<div className={styles['root']} data-slot='file-overlay-title-actions'>
			<div className={styles['tabActions']}>
				<FileTabTitleActions rowGroups size='icon-sm' />
			</div>
			<div className={styles['overlayActions']}>
				<TitleActionButton
					icon={full ? 'screen-normal' : 'screen-full'}
					label={intl.formatMessage(
						full ? fileOverlayMessages.restore : fileOverlayMessages.expand,
					)}
					shortcut={shortcutLabels.toggleFull}
					size='icon-sm'
					slot='file-overlay-toggle-full'
					onPress={commands.toggleFull}
				/>
				<TitleActionButton
					icon='close'
					label={intl.formatMessage(fileOverlayMessages.closeOverlay)}
					shortcut={shortcutLabels.closeOverlay}
					size='icon-sm'
					slot='file-overlay-close'
					onPress={commands.closeOverlay}
				/>
			</div>
		</div>
	);
}
