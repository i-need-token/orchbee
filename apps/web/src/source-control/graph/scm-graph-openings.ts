import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import { filePathName, type FilePathRules, type GitCommitChange } from '../../file-session';
import type { ScmOpenTabInput } from '../actions/openScmTab';
import { scmCommitChangeSides } from '../model/scmCommitChangeSides';
import { scmShortCommit } from '../utils/scm-ref-entries';
import { scmGraphSubject } from './scm-graph-row-text';
import type { ScmGraphEntry } from './scm-graph-tree';

type ScmOpenChange = Extract<ScmOpenTabInput, { readonly change: unknown }>['change'];

/** The tab that shows everything an entry changed. */
export function scmGraphEntryTab(intl: IntlShape, entry: ScmGraphEntry): ScmOpenChange {
	const { commit, comparison, names, repository, row } = entry;
	const nodeTitle =
		row.kind === 'incoming'
			? sourceControlMessages.graphIncomingTitle
			: sourceControlMessages.graphOutgoingTitle;
	return {
		commit: comparison.to,
		kind: 'commit-diff',
		parent: comparison.from,
		repository,
		reveal: null,
		title:
			commit === null
				? intl.formatMessage(nodeTitle, { from: names?.from, to: names?.to })
				: intl.formatMessage(sourceControlMessages.timelineCommitTitle, {
						ref: scmShortCommit(commit.commit),
						subject: scmGraphSubject(commit),
					}),
	};
}

/** The version an entry's changes lead to, as VS Code names it in a tab's title. */
function versionText(intl: IntlShape, { commit, row }: ScmGraphEntry): string {
	switch (row.kind) {
		case 'incoming':
			return intl.formatMessage(sourceControlMessages.graphIncoming);
		case 'outgoing':
			return intl.formatMessage(sourceControlMessages.graphOutgoing);
		case 'commit':
		case 'head':
			return scmShortCommit(commit?.commit ?? '');
	}
}

interface ScmGraphChangeOf {
	readonly change: GitCommitChange;
	readonly entry: ScmGraphEntry;
}

/** The tab of a file an entry changed: the two versions, or the one that there is; null without any. */
export function scmGraphChangeTab(
	intl: IntlShape,
	{ change, entry }: ScmGraphChangeOf,
	rules: FilePathRules,
): ScmOpenChange | null {
	const { comparison, repository } = entry;
	const { modified, original } = scmCommitChangeSides(
		change,
		{ commit: comparison.to, parent: comparison.from, repository },
		rules,
	);
	const titled = (path: string, version: string): string =>
		intl.formatMessage(sourceControlMessages.graphVersionTitle, {
			name: filePathName(path, rules),
			version,
		});
	const before = titled(change.original ?? change.path, scmShortCommit(comparison.from ?? ''));
	const after = titled(change.path, versionText(intl, entry));
	if (original === null) {
		return modified && { kind: 'change', left: null, right: modified, title: after };
	}
	if (modified === null) return { kind: 'change', left: null, right: original, title: before };
	return {
		kind: 'change',
		left: original,
		right: modified,
		title: intl.formatMessage(sourceControlMessages.graphCompareTitle, {
			from: before,
			to: after,
		}),
	};
}

/** The tab of a file as an entry leaves it; null for a file it deletes. */
export function scmGraphVersionTab(
	intl: IntlShape,
	{ change, entry }: ScmGraphChangeOf,
	rules: FilePathRules,
): ScmOpenChange | null {
	const { comparison, repository } = entry;
	const { modified } = scmCommitChangeSides(
		change,
		{ commit: comparison.to, parent: comparison.from, repository },
		rules,
	);
	if (modified === null) return null;
	return {
		kind: 'change',
		left: null,
		right: modified,
		title: intl.formatMessage(sourceControlMessages.graphVersionTitle, {
			name: filePathName(change.path, rules),
			version: versionText(intl, entry),
		}),
	};
}
