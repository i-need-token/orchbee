import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import { DesktopSheet } from '../desktop-sheet/DesktopSheet';
import { ProductIcon, type ProductIconName } from '../product-icon/ProductIcon';
import styles from './DesktopFileBar.module.css';

/** How a changed file stands, which its letter says. */
type DesktopChangeStatus = 'added' | 'deleted' | 'modified' | 'untracked';

/** One changed file: its name, its type, its folder, how it changed, and whether it is the one the
 * person opened, whose row shows its tools. */
export interface DesktopChange {
	readonly name: string;
	readonly type: DesktopFileType;
	readonly folder: string;
	readonly status: DesktopChangeStatus;
	readonly selected?: boolean;
}

// The letter at the end of a changed file's row, as VS Code writes it.
const LETTERS = {
	added: 'A',
	deleted: 'D',
	modified: 'M',
	untracked: 'U',
} as const satisfies Record<DesktopChangeStatus, string>;

// The File Bar's views before Source Control, in the order of their toggles, and the buttons at the end
// of a repository's row and of a changed file's.
const VIEWS: readonly ProductIconName[] = ['files', 'search'];
const REPOSITORY_TOOLS: readonly ProductIconName[] = [
	'git-branch',
	'check',
	'refresh',
	'git-graph',
	'ellipsis',
];
const FILE_TOOLS: readonly ProductIconName[] = ['go-to-file', 'discard', 'add'];

function Tools({ icons }: { icons: readonly ProductIconName[] }): ReactElement {
	return (
		<span className={styles['tools']}>
			{icons.map((icon) => (
				<span className={styles['tool']} key={icon}>
					<ProductIcon name={icon} />
				</span>
			))}
		</span>
	);
}

/**
 * The File Bar of the desktop application in its Source Control view: on the window's ground the toggles
 * of its three views, the last one raised with the number of changes, then the menu and the button that
 * hides the File Bar; on a sheet under them the repository's row, the commit message a person wrote, the
 * Commit button and the changed files, one row each with its type's icon, name, folder and the letter of
 * its status in that status's color.
 */
export function DesktopFileBar({
	repository,
	message,
	changes,
}: {
	repository: string;
	message: string;
	changes: readonly DesktopChange[];
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['fileBar']}>
			<div className={styles['views']}>
				{VIEWS.map((view) => (
					<span className={styles['view']} key={view}>
						<ProductIcon name={view} />
					</span>
				))}
				<span className={styles['view']} data-selected=''>
					<ProductIcon name='source-control' />
					<span className={styles['pending']}>{changes.length}</span>
				</span>
				<span className={styles['menu']}>
					<ProductIcon name='ellipsis' />
				</span>
				<span className={styles['toggle']}>
					<ProductIcon name='sidebar-right' />
				</span>
			</div>
			<DesktopSheet>
				<div className={styles['list']}>
					<div className={styles['row']} data-level='section'>
						<ProductIcon name='chevron-down' size='disclosure' />
						{t(sourceControlMessages.groupWorkingTree)}
						<Tools icons={['ellipsis']} />
					</div>
					<div className={styles['row']}>
						<ProductIcon name='chevron-down' size='disclosure' />
						<ProductIcon name='repo' />
						<span className={styles['name']}>{repository}</span>
						<Tools icons={REPOSITORY_TOOLS} />
					</div>
					<div className={styles['message']}>{message}</div>
					<div className={styles['commit']}>
						<span className={styles['commitName']}>
							<ProductIcon name='check' />
							{t(sourceControlMessages.buttonCommit)}
						</span>
						<span className={styles['commitMenu']}>
							<ProductIcon name='chevron-down' />
						</span>
					</div>
					<div className={styles['row']} data-level='group'>
						<ProductIcon name='chevron-down' size='disclosure' />
						{t(sourceControlMessages.groupWorkingTree)}
						<span className={styles['count']}>{changes.length}</span>
					</div>
					{changes.map(({ name, type, folder, status, selected = false }) => (
						<div
							className={styles['row']}
							data-level='file'
							data-selected={selected ? '' : undefined}
							key={`${folder}/${name}`}
						>
							<DesktopFileIcon type={type} />
							<span className={styles['name']} data-deleted={status === 'deleted' ? '' : undefined}>
								{name}
							</span>
							<span className={styles['folder']}>{folder}</span>
							{selected ? <Tools icons={FILE_TOOLS} /> : null}
							<span className={styles['letter']} data-status={status}>
								{LETTERS[status]}
							</span>
						</div>
					))}
				</div>
			</DesktopSheet>
		</div>
	);
}
