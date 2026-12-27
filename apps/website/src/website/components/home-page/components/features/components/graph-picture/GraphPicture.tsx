import {
	fileTimelineMessages,
	gitGraphMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import { DesktopPageToolbar } from '../../../../../desktop-page-toolbar/DesktopPageToolbar';
import { DesktopSheet } from '../../../../../desktop-sheet/DesktopSheet';
import { ProductIcon } from '../../../../../product-icon/ProductIcon';
import styles from './GraphPicture.module.css';
import { DOTS, LINES, LINES_HEIGHT, LINES_WIDTH, lanesAt } from './graph-drawing';
import { COMMITS, type GraphBranch, type GraphTime } from './graph-history';

/** When a commit was made, as short as the product writes it in the page language. */
function writtenTime(intl: IntlShape, time: GraphTime): string {
	if (time === 'yesterday') return intl.formatRelativeTime(-1, 'day', { numeric: 'auto' });
	if ('unit' in time) return intl.formatMessage(fileTimelineMessages.timeAgo, { ...time });
	// Noon in every time zone's reckoning of the day, in a year that shows nowhere.
	return intl.formatDate(Date.UTC(2001, time.month - 1, time.day, 12), {
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC',
	});
}

/** A branch's label on the row of its newest commit, tinted with its line's color: its folder quieter
 * than its name. The one checked out carries the mark of that and the remote that has it too. */
function Label({ name, branch }: { name: string; branch: GraphBranch }): ReactElement {
	const slash = name.indexOf('/') + 1;
	const current = branch === 'main';
	return (
		<span className={styles['label']} data-branch={branch}>
			<ProductIcon name={current ? 'target' : 'git-branch'} size='disclosure' />
			<span className={styles['labelName']}>
				<span className={styles['labelFolder']}>{name.slice(0, slash)}</span>
				{name.slice(slash)}
			</span>
			{current ? <span className={styles['labelRemote']}>origin</span> : null}
		</span>
	);
}

/** The application's Git Graph: the commits of every branch, newest first, beside the lines that lead from
 * each to the ones before it, with who made each and when. Its words follow the page language; commits
 * are English in every one. It is a picture labelled by `label`. */
export function GraphPicture({ label }: { label: string }): ReactElement {
	const intl = useOrchbeeIntl();
	const { formatMessage: t } = intl;
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['page']}>
				<DesktopSheet>
					<div className={styles['view']}>
						<DesktopPageToolbar
							lead={[{ icon: 'sidebar-left-off' }]}
							choices={[
								{ label: t(gitGraphMessages.scopeAll) },
								{ label: 'main', icon: 'git-branch' },
							]}
							field={t(gitGraphMessages.search)}
							tools={[
								{ icon: 'git-fetch' },
								{ icon: 'repo-pull' },
								{ icon: 'repo-push', count: 2 },
								{ icon: 'refresh' },
								{ icon: 'ellipsis' },
							]}
						/>
						<div className={styles['row']} data-heading=''>
							<span className={styles['message']} data-lanes='2'>
								{t(gitGraphMessages.columnMessage)}
							</span>
							<span>{t(gitGraphMessages.columnAuthor)}</span>
							<span>{t(gitGraphMessages.columnDate)}</span>
						</div>
						<div className={styles['history']}>
							<svg
								className={styles['lines']}
								width={LINES_WIDTH}
								height={LINES_HEIGHT}
								viewBox={`0 0 ${String(LINES_WIDTH)} ${String(LINES_HEIGHT)}`}
								aria-hidden='true'
							>
								{LINES.map(({ path, branch }) => (
									<path className={styles['line']} d={path} data-branch={branch} key={path} />
								))}
								{DOTS.map(({ id, x, y, branch, merge, clear }, row) => (
									<g data-branch={branch} key={id}>
										<circle className={styles['clear']} cx={x} cy={y} r={clear} />
										{row === 0 ? (
											<circle className={styles['ring']} cx={x} cy={y} r={5} strokeWidth={2} />
										) : null}
										{merge && row > 0 ? (
											<circle className={styles['ring']} cx={x} cy={y} r={4.5} strokeWidth={1} />
										) : null}
										{row === 0 ? null : (
											<circle className={styles['dot']} cx={x} cy={y} r={merge ? 2 : 4} />
										)}
									</g>
								))}
							</svg>
							{COMMITS.map(
								({ id, subject, branch, label: name, merge = false, author, time }, row) => (
									<div className={styles['row']} key={id}>
										<span className={styles['message']} data-lanes={lanesAt(row)}>
											{name === undefined ? null : <Label name={name} branch={branch} />}
											<span
												className={styles['subject']}
												data-quiet={merge && row > 0 ? '' : undefined}
												data-current={row === 0 ? '' : undefined}
											>
												{subject}
											</span>
										</span>
										<span className={styles['meta']}>{author}</span>
										<span className={styles['meta']}>{writtenTime(intl, time)}</span>
									</div>
								),
							)}
						</div>
					</div>
				</DesktopSheet>
			</div>
		</DesktopCloseUp>
	);
}
