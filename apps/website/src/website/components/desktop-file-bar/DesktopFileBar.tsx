import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon, type CodiconName } from '../codicon/Codicon';
import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import styles from './DesktopFileBar.module.css';

/** How a changed file stands, which its letter says. */
type DesktopChangeStatus = 'added' | 'deleted' | 'modified' | 'untracked';

/** One changed file: its name, its type, its folder and how it changed. */
export interface DesktopChange {
	readonly name: string;
	readonly type: DesktopFileType;
	readonly folder: string;
	readonly status: DesktopChangeStatus;
}

// The letter at the end of a changed file's row, as VS Code writes it.
const LETTERS = {
	added: 'A',
	deleted: 'D',
	modified: 'M',
	untracked: 'U',
} as const satisfies Record<DesktopChangeStatus, string>;

// The File Bar's views, in the order of their toggles.
const VIEWS: readonly CodiconName[] = ['files', 'search', 'source-control'];

// The commit key the message box names, as a Mac writes it.
const COMMIT_KEY = '⌘Enter';

/**
 * The File Bar of the desktop application in its Source Control view: the toggles of its three
 * views, Explorer, Search and Source Control, with the last one selected; the commit message box
 * and the Commit button; then the Changes with their count, one row per file with its type's icon,
 * name, folder and status letter, the letter alone in the color of its status, as VS Code draws them.
 * Its colors are the product's tokens, so it takes the appearance of the element that holds it.
 */
export function DesktopFileBar({
	branch,
	changes,
}: {
	branch: string;
	changes: readonly DesktopChange[];
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['fileBar']}>
			<div className={styles['views']}>
				{VIEWS.map((view) => (
					<span
						className={styles['view']}
						data-selected={view === 'source-control' ? '' : undefined}
						key={view}
					>
						<Codicon name={view} />
					</span>
				))}
			</div>
			<div className={styles['message']}>
				{t(sourceControlMessages.inputPlaceholder, { branch, key: COMMIT_KEY })}
			</div>
			<div className={styles['commit']}>
				<Codicon name='check' />
				{t(sourceControlMessages.buttonCommit)}
			</div>
			<div className={styles['group']}>
				<Codicon name='chevron-down' size='disclosure' />
				<span className={styles['groupName']}>{t(sourceControlMessages.groupWorkingTree)}</span>
				<span className={styles['count']}>{changes.length}</span>
			</div>
			{changes.map((change) => (
				<div className={styles['change']} key={`${change.folder}/${change.name}`}>
					<DesktopFileIcon type={change.type} />
					<span
						className={styles['name']}
						data-deleted={change.status === 'deleted' ? '' : undefined}
					>
						{change.name}
					</span>
					<span className={styles['folder']}>{change.folder}</span>
					<span className={styles['letter']} data-status={change.status}>
						{LETTERS[change.status]}
					</span>
				</div>
			))}
		</div>
	);
}
