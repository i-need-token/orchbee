import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../../../../../codicon/Codicon';
import { DesktopPageToolbar } from '../../../../../desktop-page-toolbar/DesktopPageToolbar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf, trackOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import { tellStory, type Cue } from '../../../../../figure/tellStory';
import { LINES_HEIGHT, LINES_WIDTH, dots, lines } from './graph-drawing';
import { COMMITS, type GraphBranch } from './graph-history';
import styles from './GraphWindow.module.css';

/** The story of a graph: an Agent commits on its branch, then the branches come back into main, one after
 * the other. */
const STORY = tellStory(
	{ commits: 1500, merges: 1900, mergesAgain: 1900 },
	{ still: 'mergesAgain', rest: 3600 },
);
const { cue, track } = STORY;

// When the lines of each commit that comes during the story show, newest first. Its row waits above the
// view.
const ARRIVALS = [cue('mergesAgain'), cue('merges'), cue('commits')] as const;
// How many of them are still to come.
const TO_COME = track('3', ['commits', '2'], ['merges', '1'], ['mergesAgain', '0']);

// Where main stands over the story: which commit's row has its label, and from when until when.
const MAIN: Readonly<Record<string, Cue>> = {
	'photos-smaller': cue('start', 'merges'),
	'merge-totals': cue('merges', 'mergesAgain'),
	'merge-passkeys': cue('mergesAgain'),
};
const PASSKEYS: Readonly<Record<string, Cue>> = {
	'passkey-api': cue('start', 'commits'),
	'passkey-tests': cue('commits'),
};

/** A branch's label on the row of its newest commit: its folder quieter than its name, its line's color
 * on the icon alone, or all over where it is checked out (`current`). */
function Label({
	name,
	branch,
	current = false,
	shows,
}: {
	name: string;
	branch: GraphBranch;
	current?: boolean;
	shows?: Cue | undefined;
}): ReactElement {
	const slash = name.indexOf('/') + 1;
	return (
		<span
			className={styles['label']}
			data-current={current ? '' : undefined}
			data-branch={branch}
			data-cut=''
			data-cue={cueOf(shows)}
		>
			<Codicon name='git-branch' />
			<span className={styles['labelName']}>
				<span className={styles['labelFolder']}>{name.slice(0, slash)}</span>
				{name.slice(slash)}
			</span>
		</span>
	);
}

/**
 * The desktop application with its Sidebar hidden on its Git Graph, as narrow as whatever holds it: the
 * commits of every branch, newest first, beside the lines that lead from each to the ones before it.
 * Commits that come push the others down. Its texts follow the page language, commits are English in
 * every one. It is a picture labelled by `label`.
 */
export function GraphWindow({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<Figure story={STORY}>
			<DesktopWindow label={label} size='fit'>
				<DesktopTabStrip
					tabs={[{ title: t(gitGraphMessages.title), icon: 'git-graph' }]}
					sidebarHidden
					end='cut'
				/>
				<div className={styles['page']}>
					<DesktopPageToolbar
						lead={['layout-sidebar-left-off']}
						choices={[
							{ label: t(gitGraphMessages.scopeAll) },
							{ label: 'main', icon: 'git-branch' },
						]}
						tools={['search', 'git-fetch', 'repo-pull', 'cloud-upload', 'ellipsis']}
					/>
					<div className={styles['header']}>{t(gitGraphMessages.columnMessage)}</div>
					<div className={styles['view']}>
						<div
							className={styles['history']}
							data-step={TO_COME.still}
							data-steps={trackOf(TO_COME)}
						>
							<svg
								className={styles['lines']}
								width={LINES_WIDTH}
								height={LINES_HEIGHT}
								viewBox={`0 0 ${String(LINES_WIDTH)} ${String(LINES_HEIGHT)}`}
								aria-hidden='true'
							>
								{lines().map(({ path, branch, row }) => (
									<path
										className={styles['line']}
										d={path}
										data-branch={branch}
										key={path}
										data-cue={cueOf(ARRIVALS[row])}
									/>
								))}
								{dots().map(({ id, x, y, branch, merge }) => (
									<g data-branch={branch} key={id}>
										<circle className={styles['dot']} cx={x} cy={y} r={merge ? 3 : 4} />
										{MAIN[id] === undefined ? null : (
											<g data-cut='' data-cue={cueOf(MAIN[id])}>
												<circle className={styles['hole']} cx={x} cy={y} r={7} />
												<circle className={styles['ring']} cx={x} cy={y} r={6} />
												<circle className={styles['dot']} cx={x} cy={y} r={3} />
											</g>
										)}
									</g>
								))}
							</svg>
							{COMMITS.map(({ id, subject, branch, label: name, merge = false, wide = false }) => (
								<div className={styles['commit']} data-wide={wide ? '' : undefined} key={id}>
									{MAIN[id] === undefined ? null : (
										<Label name='main' branch='main' current shows={MAIN[id]} />
									)}
									{name === undefined ? null : (
										<Label name={name} branch={branch} shows={PASSKEYS[id]} />
									)}
									<span className={styles['subject']} data-quiet={merge ? '' : undefined}>
										{subject}
									</span>
								</div>
							))}
						</div>
					</div>
				</div>
			</DesktopWindow>
		</Figure>
	);
}
