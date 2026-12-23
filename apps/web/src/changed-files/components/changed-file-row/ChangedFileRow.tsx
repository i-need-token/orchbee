import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { relativeFilePath } from '../../../file-session';
import { VirtualTreeLabel, type VirtualTreeRowState } from '../../../virtual-tree';
import type { ChangedFilesPlace } from '../../changed-file-rows';
import styles from './ChangedFileRow.module.css';

/** A file that a change touches, as a list of them tells it. */
export interface ChangedFile {
	/** Its folder. */
	readonly description: string;
	readonly name: string;
	readonly path: string;
	/** Where it was before; null for a file that did not move. */
	readonly renamedFrom: { readonly path: string } | null;
	readonly status: 'added' | 'deleted' | 'modified' | 'renamed';
}

const STATUS_LETTERS: Readonly<Record<ChangedFile['status'], string>> = {
	added: 'A',
	deleted: 'D',
	modified: 'M',
	renamed: 'R',
};

interface ChangedFileRowProps {
	/** What stands before the letter, such as how many lines changed. */
	readonly children?: ReactNode;
	readonly file: ChangedFile;
	readonly place: ChangedFilesPlace;
	/** Whether the file's folder shows after its name, as in a list without folder rows. */
	readonly showsFolder: boolean;
	readonly state: VirtualTreeRowState;
}

/** A row of a list of changed files, with the file's icon and the letter of what happened to it. */
export function ChangedFileRow({
	children,
	file,
	place: { root, rules },
	showsFolder,
	state,
}: ChangedFileRowProps): ReactNode {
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
			{children === undefined ? null : <span className={styles['beside']}>{children}</span>}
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
