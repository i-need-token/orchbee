import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useMemo, type ReactNode } from 'react';

import { fileTabName } from '../../../../../../../fileTabName';
import {
	fileTabFile,
	fileTabIcon,
	fileTabPath,
	isReadonlyFileTab,
	splitFileTabPath,
} from '../../../../../../../model';
import { useFileGitDecoration } from '../../../../../../useFileGitDecoration';
import { useUnsavedFileTabLists } from '../../../../../../useUnsavedFileTabLists';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostGitDecorations,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { useFileOverlayPlace } from '../../hooks/useFileOverlayPlace';
import { fileTabDescriptions } from '../../utils/fileTabDescriptions';
import { FileTabIcon } from '../file-tab-icon/FileTabIcon';
import { FileTabLabel } from '../file-tab-label/FileTabLabel';
import styles from './FileOverlayPipTitle.module.css';

interface FileOverlayPipTitleProps {
	/** How many views the frame holds, which it tells where there are more than the one it shows. */
	readonly count?: number;
}

/**
 * Picture-in-picture's title: what the active tab shows, told as its tab tells it, with room at its
 * end for the controls that show over it.
 */
export function FileOverlayPipTitle({ count = 1 }: FileOverlayPipTitleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { activeId, previewId, tabs } = useFileOverlayHostStore((state) => state.tabs);
	const changes = useFileOverlayHostChanges();
	const place = useFileOverlayPlace();
	const descriptions = useMemo(() => fileTabDescriptions(tabs, place), [place, tabs]);
	const unsavedLists = useUnsavedFileTabLists(tabs, changes);
	const index = tabs.findIndex((tab) => tab.id === activeId);
	const tab = tabs[index];
	const gitPath = tab === undefined ? null : (fileTabFile(tab.input)?.resource.path ?? null);
	const git = useFileGitDecoration(useFileOverlayHostGitDecorations(), gitPath);
	if (tab === undefined) return null;
	const { input } = tab;
	const filePath = fileTabPath(input);
	const { name: fileName } = splitFileTabPath(filePath);
	return (
		<div className={styles['root']} data-slot='file-overlay-pip-title'>
			<span className={styles['icon']}>
				<FileTabIcon fileName={fileName} filePath={filePath} icon={fileTabIcon(input)} />
			</span>
			<FileTabLabel
				cutsShort
				deleted={tab.deleted}
				description={descriptions[index] ?? ''}
				git={git}
				name={fileTabName(tab, fileName, intl)}
				preview={tab.id === previewId}
				readonly={isReadonlyFileTab(input)}
			/>
			{count > 1 ? (
				<span className={styles['count']}>
					{intl.formatMessage(workbenchMessages.floatingWindowPipCount, { count })}
				</span>
			) : null}
			{tab.unsaved || unsavedLists.has(tab.id) ? (
				<span className={styles['icon']}>
					<ProductIcon name='unsaved' />
				</span>
			) : null}
		</div>
	);
}
