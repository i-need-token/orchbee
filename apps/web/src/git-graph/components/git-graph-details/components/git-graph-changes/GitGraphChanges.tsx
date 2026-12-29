import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useMemo, type ComponentProps, type ReactNode } from 'react';

import type { FileError } from '../../../../../file-session';
import type { GraphPanes } from '../../../../model/graph-panes';
import type { GraphChange } from '../../../../model/GraphChangeReads';
import { linesChanged } from '../../../../utils/graph-files';
import { GitGraphTool } from '../../../git-graph-tool/GitGraphTool';
import { GitGraphFiles } from '../git-graph-files/GitGraphFiles';
import { GitGraphLineCount } from '../git-graph-line-count/GitGraphLineCount';
import styles from './GitGraphChanges.module.css';

interface GitGraphChangesProps extends Pick<
	ComponentProps<typeof GitGraphFiles>,
	'details' | 'list' | 'menuOf' | 'menuOfFolder' | 'onLeave' | 'onOpen' | 'platform'
> {
	/** What they are compared with, where that can be chosen. */
	readonly against: ReactNode;
	/** The files that changed; null while they are read. */
	readonly changes: readonly GraphChange[] | null;
	readonly error: FileError | null;
	/** Whether what is missing is being read; without a session it waits for one. */
	readonly live: boolean;
	/** Opens all of them in one tab; null where no tab shows them. */
	readonly onOpenAll: (() => void) | null;
	readonly onRetry: () => void;
	readonly onView: (view: GraphPanes['files']) => void;
	readonly place: ComponentProps<typeof GitGraphFiles>['place'] | null;
	readonly view: GraphPanes['files'];
}

/** The files something changed, how many there are, and how many lines changed in them. */
export function GitGraphChanges({
	against,
	changes,
	details,
	error,
	list,
	live,
	menuOf,
	menuOfFolder,
	onLeave,
	onOpen,
	onOpenAll,
	onRetry,
	onView,
	place,
	platform,
	view,
}: GitGraphChangesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const lines = useMemo(() => linesChanged(changes ?? []), [changes]);
	const files = (): ReactNode => {
		if (error !== null) {
			return (
				<div className={styles['failed']} role='alert'>
					{intl.formatMessage(gitGraphMessages.failed)}
					{error.detail === undefined ? null : (
						<span className={styles['reason']}>{error.detail}</span>
					)}
					<Button size='xs' variant='secondary' onClick={onRetry}>
						{intl.formatMessage(gitGraphMessages.retry)}
					</Button>
				</div>
			);
		}
		if (changes === null || place === null) {
			return live ? (
				<p aria-live='polite' className={styles['reading']}>
					{intl.formatMessage(gitGraphMessages.loading)}
				</p>
			) : null;
		}
		return (
			<>
				<div className={styles['heading']}>
					<h3 className={styles['count']}>
						{intl.formatMessage(gitGraphMessages.files, { count: changes.length })}
					</h3>
					<GitGraphLineCount lines={lines} />
					{changes.length === 0 ? null : (
						<span className={styles['tools']}>
							<GitGraphTool
								icon={view === 'tree' ? 'list-flat' : 'list-tree'}
								label={intl.formatMessage(
									view === 'tree' ? gitGraphMessages.filesList : gitGraphMessages.filesTree,
								)}
								row
								onClick={() => onView(view === 'tree' ? 'list' : 'tree')}
							/>
							{onOpenAll === null ? null : (
								<GitGraphTool
									icon='diff-multiple'
									label={intl.formatMessage(gitGraphMessages.openAll)}
									row
									onClick={onOpenAll}
								/>
							)}
						</span>
					)}
				</div>
				{changes.length === 0 ? null : (
					<GitGraphFiles
						changes={changes}
						details={details}
						list={list}
						menuOf={menuOf}
						menuOfFolder={menuOfFolder}
						place={place}
						platform={platform}
						view={view}
						onLeave={onLeave}
						onOpen={onOpen}
					/>
				)}
			</>
		);
	};
	return (
		<div className={styles['root']}>
			{against === null ? null : <div className={styles['against']}>{against}</div>}
			{files()}
		</div>
	);
}
