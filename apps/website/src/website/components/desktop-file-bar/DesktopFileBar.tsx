import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon, type CodiconName } from '../codicon/Codicon';
import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import { cueOf, present, trackOf, typedOf } from '../figure/figure-attributes';
import type { Cue, Flag, Typing } from '../figure/tellStory';
import styles from './DesktopFileBar.module.css';

/** How a changed file stands, which its letter says. */
type DesktopChangeStatus = 'added' | 'deleted' | 'modified' | 'untracked';

/** One changed file: its name, its type, its folder, how it changed, and whether it is the one the
 * person opened. `place` names its row for a figure's pointer. */
export interface DesktopChange {
	readonly name: string;
	readonly type: DesktopFileType;
	readonly folder: string;
	readonly status: DesktopChangeStatus;
	readonly selected?: Flag;
	readonly place?: string;
}

/** The commit the person makes: its message as they type it, while the box has the keys (`focus`), the
 * time the box is empty before it (`empty`) and the time it holds it (`written`), and the time before
 * the commit and after. `messagePlace` and `commitPlace` name the box, at its end, where the
 * pointer leaves the message in sight, and the button for a figure's pointer. */
interface DesktopCommit {
	readonly message: string;
	readonly typing: Typing;
	readonly focus: Flag;
	readonly empty: Cue;
	readonly written: Cue;
	readonly before: Cue;
	readonly after: Cue;
	readonly messagePlace: string;
	readonly commitPlace: string;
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

// The buttons at the end of a repository's row.
const REPOSITORY_TOOLS: readonly CodiconName[] = ['check', 'refresh', 'git-graph', 'ellipsis'];

// The commit key the message box names, as a Mac writes it.
const COMMIT_KEY = '⌘Enter';

/**
 * The File Bar of the desktop application in its Source Control view, docked at the window's end: the
 * toggles of its three views, the last one selected and with the number of changes, then the menu and
 * the button that hides the File Bar; the repository's row; the commit message box and the Commit
 * button; then the Changes with their count, one row per file with its type's icon, name, folder and
 * status letter, the letter alone in the color of its status, as VS Code draws them. Once the person has
 * committed, nothing is left to list, and the button offers to send the commit on.
 */
export function DesktopFileBar({
	repository,
	branch,
	changes,
	commit: { message, typing, focus, empty, written, before, after, messagePlace, commitPlace },
}: {
	repository: string;
	branch: string;
	changes: readonly DesktopChange[];
	commit: DesktopCommit;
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
						{view === 'source-control' ? (
							<span className={styles['pending']} data-cue={cueOf(before)}>
								{changes.length}
							</span>
						) : null}
					</span>
				))}
				<span className={styles['menu']}>
					<Codicon name='ellipsis' />
				</span>
				<span className={styles['toggle']}>
					<Codicon name='layout-sidebar-right' />
				</span>
			</div>
			<div className={styles['section']}>
				<Codicon name='chevron-down' size='disclosure' />
				<span className={styles['sectionName']}>{t(sourceControlMessages.groupWorkingTree)}</span>
				<span className={styles['tool']}>
					<Codicon name='ellipsis' />
				</span>
			</div>
			<div className={styles['repository']}>
				<span className={styles['twistie']}>
					<Codicon name='chevron-down' />
				</span>
				<Codicon name='repo' />
				<span className={styles['repositoryName']}>{repository}</span>
				<span className={styles['branch']} data-cut='' data-cue={cueOf(before)}>
					<Codicon name='git-branch-changes' />
					{branch}*
				</span>
				<span className={styles['branch']} data-cut='' data-cue={cueOf(after)}>
					<Codicon name='git-branch' />
					{branch}
				</span>
				<span className={styles['tool']}>
					<Codicon name='sync' />
				</span>
				<span className={styles['ahead']} data-cue={cueOf(after)}>
					0↓ 1↑
				</span>
				{REPOSITORY_TOOLS.map((tool) => (
					<span className={styles['tool']} key={tool}>
						<Codicon name={tool} />
					</span>
				))}
			</div>
			<div className={styles['message']} data-focus={present(focus)} data-focuses={trackOf(focus)}>
				<span className={styles['placeholder']} data-cut='' data-cue={cueOf(empty)}>
					{t(sourceControlMessages.inputPlaceholder, { branch, key: COMMIT_KEY })}
				</span>
				<span className={styles['placeholder']} data-cut='' data-cue={cueOf(after)}>
					{t(sourceControlMessages.inputPlaceholder, { branch, key: COMMIT_KEY })}
				</span>
				<span data-cut='' data-cue={cueOf(written)}>
					<span data-typed={typedOf(typing)}>{message}</span>
				</span>
				<span className={styles['messageEnd']} data-place={messagePlace} />
			</div>
			<div className={styles['commit']} data-place={commitPlace}>
				<span className={styles['commitName']} data-cut='' data-cue={cueOf(before)}>
					<Codicon name='check' />
					{t(sourceControlMessages.buttonCommit)}
				</span>
				<span className={styles['commitMenu']} data-cut='' data-cue={cueOf(before)}>
					<Codicon name='chevron-down' />
				</span>
				<span className={styles['commitName']} data-cut='' data-cue={cueOf(after)}>
					<Codicon name='sync' />
					{t(sourceControlMessages.buttonSync)} 1↑
				</span>
			</div>
			<div className={styles['changes']} data-cut='' data-cue={cueOf(before)}>
				<div className={styles['group']}>
					<span className={styles['twistie']}>
						<Codicon name='chevron-down' />
					</span>
					<span className={styles['groupName']}>{t(sourceControlMessages.groupWorkingTree)}</span>
					<span className={styles['count']}>{changes.length}</span>
				</div>
				{changes.map(({ name, type, folder, status, selected, place }) => (
					<div
						className={styles['change']}
						data-selected={present(selected)}
						data-selects={trackOf(selected)}
						data-place={place}
						key={`${folder}/${name}`}
					>
						<DesktopFileIcon type={type} />
						<span className={styles['name']} data-deleted={status === 'deleted' ? '' : undefined}>
							{name}
						</span>
						<span className={styles['folder']}>{folder}</span>
						<span className={styles['letter']} data-status={status}>
							{LETTERS[status]}
						</span>
					</div>
				))}
			</div>
		</div>
	);
}
