import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { FileView } from '../../../../../../../../../file-previews';
import { OverlayChoice } from '../../../overlay-choice/OverlayChoice';
import styles from './FileOverlayViewSwitch.module.css';

interface FileOverlayViewSwitchProps {
	/** What the active tab shows of its file. */
	readonly shown: FileView;
	/** Shows the other view. */
	readonly onToggle: () => void;
}

/** The choice between a file's preview and its code. */
export function FileOverlayViewSwitch({ onToggle, shown }: FileOverlayViewSwitchProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<OverlayChoice<FileView>
				choices={[
					{ choice: 'preview', label: intl.formatMessage(fileOverlayMessages.viewPreview) },
					{ choice: 'code', label: intl.formatMessage(fileOverlayMessages.viewCode) },
				]}
				chosen={shown}
				label={intl.formatMessage(fileOverlayMessages.viewSwitch)}
				slot='file-overlay-view-switch'
				onChoose={onToggle}
			/>
		</div>
	);
}
