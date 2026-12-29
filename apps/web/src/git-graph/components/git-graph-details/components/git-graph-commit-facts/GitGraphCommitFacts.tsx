import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, useRef, type MouseEvent, type ReactNode } from 'react';

import type { GitCommitDetails, GitCommitSummary } from '../../../../../file-session';
import { useGraphMenu } from '../../../../hooks/useGraphMenu';
import type { GitGraphModel, GraphAskedTag } from '../../../../model/GitGraphModel';
import type { GraphReadState } from '../../../../model/GraphChangeReads';
import type { GraphDetailsView } from '../../../../model/GraphDetailsView';
import { withGraphFilter } from '../../../../model/graph-find';
import type { ShownHistory } from '../../../../model/shown-history';
import type { GraphMenuGroup, GraphMenuTarget } from '../../../../types/graph-menu';
import { childrenShown } from '../../../../utils/childrenShown';
import { messageBody } from '../../../../utils/commit-message';
import { formatFullTime, formatGraphTime } from '../../../../utils/graph-time';
import { GitGraphMenu } from '../../../git-graph-menu/GitGraphMenu';
import { GitGraphTool } from '../../../git-graph-tool/GitGraphTool';
import { GitGraphCommitLink } from '../git-graph-commit-link/GitGraphCommitLink';
import { GitGraphHolders } from '../git-graph-holders/GitGraphHolders';
import { GitGraphMessage } from '../git-graph-message/GitGraphMessage';
import { GitGraphTagFacts } from '../git-graph-tag-facts/GitGraphTagFacts';
import styles from './GitGraphCommitFacts.module.css';

interface GitGraphCommitFactsProps {
	/** The tag whose details were asked for; null for none. */
	readonly askedTag: GraphAskedTag | null;
	readonly commit: string;
	/** Everything the commit says; null while it is read. */
	readonly details: GitCommitDetails | null;
	readonly history: ShownHistory;
	readonly menuOf: (target: GraphMenuTarget) => readonly GraphMenuGroup[];
	readonly model: GitGraphModel;
	readonly onOpenLink: ((url: string) => void) | null;
	readonly parents: readonly string[];
	/** What the list shows of it already. */
	readonly summary: GitCommitSummary | undefined;
	/** What the tags on it say. */
	readonly tags: GraphReadState['tags'];
	/** How its details were left. */
	readonly view: GraphDetailsView;
}

/** The committer GitHub writes on what people merge on its pages, which tells nobody anything. */
const WEB_COMMITTER = 'noreply@github.com';

/** What a commit says, who made it, and where it stands. */
export function GitGraphCommitFacts({
	askedTag,
	commit,
	details,
	history,
	menuOf,
	model,
	onOpenLink,
	parents,
	summary,
	tags,
	view,
}: GitGraphCommitFactsProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** What gets the keys back after a menu asked for here. */
	const keys = useRef<HTMLElement | null>(null);
	const menu = useGraphMenu(keys);
	const children = useMemo(() => childrenShown(history, commit), [commit, history]);
	const now = Date.now();
	const body = details === null ? '' : messageBody(details.message);
	const authorName = details?.authorName ?? summary?.authorName;
	const authorTimeMs = details?.authorTimeMs ?? summary?.authorTimeMs;
	const committed =
		details !== null &&
		details.committerEmail !== WEB_COMMITTER &&
		details.committerEmail !== details.authorEmail &&
		details.committerName !== details.authorName;
	const subject = summary?.subject ?? details?.message.split('\n')[0];
	const said = [subject, details?.message.trim()];
	// A tag that only repeats the commit is left out, unless it is the one that was asked for.
	const saying = tags.filter(
		({ message, name }) => name === askedTag?.name || !said.includes(message?.trim()),
	);
	const links = (commits: readonly string[]): ReactNode =>
		commits.map((name) => <GitGraphCommitLink commit={name} key={name} model={model} quiet />);
	/** A branch or tag named here has the menu its label in the graph has; the rest has none. */
	const onContextMenu = ({ target }: MouseEvent): void => {
		const label = target instanceof Element ? target.closest('[data-reference]') : null;
		const name = label?.getAttribute('data-reference') ?? null;
		// A name that is no button cannot take the keys, which then stay where they were.
		const taking = label instanceof HTMLButtonElement ? label : label?.ownerDocument.activeElement;
		keys.current = taking instanceof HTMLElement ? taking : null;
		menu.show(name === null ? [] : menuOf({ kind: 'reference', name }));
	};
	return (
		<GitGraphMenu menu={menu}>
			<div className={styles['root']} onContextMenu={onContextMenu}>
				<h2 className={styles['subject']}>{subject}</h2>
				{body === '' ? null : (
					<GitGraphMessage history={history} model={model} text={body} onOpenLink={onOpenLink} />
				)}
				{details?.messageTruncated === true ? (
					<p className={styles['quiet']}>{intl.formatMessage(gitGraphMessages.messageTruncated)}</p>
				) : null}
				{typeof details?.notes !== 'string' ? null : (
					<section className={styles['notes']}>
						<h3 className={styles['quiet']}>{intl.formatMessage(gitGraphMessages.notes)}</h3>
						<GitGraphMessage
							history={history}
							model={model}
							text={details.notes}
							onOpenLink={onOpenLink}
						/>
					</section>
				)}
				<div className={styles['who']}>
					<div className={styles['by']}>
						<span className={styles['author']}>
							{authorName}
							{details === null ? null : (
								<span className={styles['address']}>{details.authorEmail}</span>
							)}
						</span>
						{authorName === undefined || authorName === '' ? null : (
							<GitGraphTool
								icon='list-filter'
								label={intl.formatMessage(gitGraphMessages.onlyAuthor, { author: authorName })}
								row
								onClick={() => model.findOnly(withGraphFilter('', 'author', authorName).text)}
							/>
						)}
					</div>
					{authorTimeMs === undefined ? null : (
						<time className={styles['quiet']} dateTime={new Date(authorTimeMs).toISOString()}>
							{formatFullTime(intl, authorTimeMs, now)}
						</time>
					)}
					{committed ? (
						<span className={styles['quiet']}>
							{intl.formatMessage(gitGraphMessages.committedBy, {
								name: details.committerName,
								time: formatGraphTime(intl, details.commitTimeMs, now),
							})}
						</span>
					) : null}
				</div>
				{saying.map((tag) => (
					<GitGraphTagFacts
						asked={tag.name === askedTag?.name ? askedTag : null}
						history={history}
						key={tag.name}
						model={model}
						tag={tag}
						onOpenLink={onOpenLink}
					/>
				))}
				<GitGraphHolders commit={commit} history={history} model={model} view={view} />
				{parents.length === 0 && children.length === 0 ? null : (
					<div className={styles['family']}>
						{parents.length === 0 ? null : (
							<span className={styles['relatives']}>
								{intl.formatMessage(gitGraphMessages.parents, { count: parents.length })}
								{links(parents)}
							</span>
						)}
						{children.length === 0 ? null : (
							<span className={styles['relatives']}>
								{intl.formatMessage(gitGraphMessages.children, { count: children.length })}
								{links(children)}
							</span>
						)}
					</div>
				)}
			</div>
		</GitGraphMenu>
	);
}
