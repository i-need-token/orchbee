import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { relativeFilePath } from '../../../../../../../../../../../../file-session';
import {
	VirtualTreeLabel,
	type VirtualTreeRowState,
} from '../../../../../../../../../../../../virtual-tree';
import type { FileOverlayPlace } from '../../../../../../../../../../file-overlay-contract';
import type { MultiDiffEntry } from '../../types/multi-diff-entry';
import styles from './MultiDiffFileRow.module.css';

const STATUS_LETTERS: Readonly<Record<MultiDiffEntry['status'], string>> = {
	added: 'A',
	deleted: 'D',
	modified: 'M',
	renamed: 'R',
};

interface MultiDiffFileRowProps {
	readonly file: MultiDiffEntry;
	readonly place: FileOverlayPlace;
	/** Whether the file's folder shows after its name, as in a list without folder rows. */
	readonly showsFolder: boolean;
	readonly state: VirtualTreeRowState;
}

/** A file of a multi-diff's file list, with its icon and the letter of what happened to it. */
export function MultiDiffFileRow({
	file,
	place: { root, rules },
	showsFolder,
	state,
}: MultiDiffFileRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { description, name, path, renamedFrom, status } = file;
	const relative = (full: string): string =>
		root === null ? full : relativeFilePath(full, root, rules);
	return (
		<span
			className={styles['root']}
			data-tree-hover={
				renamedFrom === null
					? path
					: intl.formatMessage(fileOverlayMessages.fileListRenamed, {
							original: relative(renamedFrom.path),
							path: relative(path),
						})
			}
		>
			<FileIcon name={name} path={path} />
			<span className={styles['name']} data-struck-through={status === 'deleted' ? '' : undefined}>
				<VirtualTreeLabel highlights={state.highlights} text={name} />
			</span>
			{showsFolder && description !== '' ? (
				<span className={styles['description']}>{description}</span>
			) : null}
			<span
				aria-label={intl.formatMessage(fileOverlayMessages.fileListStatus, { status })}
				className={styles['letter']}
				data-status={status}
				role='img'
			>
				{STATUS_LETTERS[status]}
			</span>
		</span>
	);
}
