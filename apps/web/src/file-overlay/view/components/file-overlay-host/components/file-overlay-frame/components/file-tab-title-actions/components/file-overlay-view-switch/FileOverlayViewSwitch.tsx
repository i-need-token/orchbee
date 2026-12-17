import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	TitleActionButton,
	type FrameKeysArea,
} from '../../../../../../../../../../floating-frame';
import type { FileView } from '../../../../../../../../../file-previews';
import { OverlayChoice } from '../../../overlay-choice/OverlayChoice';
import styles from './FileOverlayViewSwitch.module.css';

interface FileOverlayViewSwitchProps {
	/** Where a press leaves the keys; the overlay's frame the choice is in when absent. */
	readonly keysArea?: FrameKeysArea | undefined;
	/** The keys that show the other view; absent while nothing binds them. */
	readonly shortcut: string | undefined;
	/** What the tab shows of its file. */
	readonly shown: FileView;
	readonly size: 'icon-sm' | 'icon-xs';
	/** Whether its place has room for the words of both views. */
	readonly worded: boolean;
	/** Shows the other view. */
	readonly onToggle: () => void;
}

/**
 * The choice between a file's preview and its code, side by side in words, or where these find no room
 * a button that shows the other one.
 */
export function FileOverlayViewSwitch({
	keysArea,
	shortcut,
	shown,
	size,
	worded,
	onToggle,
}: FileOverlayViewSwitchProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (!worded) {
		return (
			<TitleActionButton
				icon={shown === 'preview' ? 'edit-code' : 'preview'}
				keysArea={keysArea}
				label={intl.formatMessage(
					shown === 'preview' ? fileOverlayMessages.viewCode : fileOverlayMessages.viewPreview,
				)}
				shortcut={shortcut}
				size={size}
				slot='file-overlay-view-switch'
				onPress={onToggle}
			/>
		);
	}
	return (
		<div className={styles['root']}>
			<OverlayChoice<FileView>
				choices={[
					{ choice: 'preview', label: intl.formatMessage(fileOverlayMessages.viewPreview) },
					{ choice: 'code', label: intl.formatMessage(fileOverlayMessages.viewCode) },
				]}
				chosen={shown}
				keysArea={keysArea}
				label={intl.formatMessage(fileOverlayMessages.viewSwitch)}
				size={size}
				slot='file-overlay-view-switch'
				onChoose={onToggle}
			/>
		</div>
	);
}
