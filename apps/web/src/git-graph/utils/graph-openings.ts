import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileChangeSide, FileTabChangeInput } from '../../file-overlay';
import {
	filePathKey,
	filePathName,
	type FilePathRules,
	type GitGraphStash,
} from '../../file-session';
import type { GraphVersions } from '../model/graph-read-request';
import type { GraphChange } from '../model/GraphChangeReads';
import { SHORT_COMMIT } from './short-commit';

interface GraphFilesPlace {
	readonly repository: string;
	readonly rules: FilePathRules;
}

/** One side of a changed file: as a commit has it, or as it is now. */
function sideOf(
	path: string,
	version: string | null,
	{ repository, rules }: GraphFilesPlace,
): FileChangeSide {
	const resource = { key: filePathKey(path, rules), path };
	return version === null
		? { kind: 'file', resource }
		: { kind: 'git', ref: version, repository, resource };
}

function sideTitle(
	intl: IntlShape,
	path: string,
	version: string | null,
	rules: FilePathRules,
): string {
	const name = filePathName(path, rules);
	return version === null
		? intl.formatMessage(sourceControlMessages.changeTitle, { name, version: 'workingTree' })
		: intl.formatMessage(sourceControlMessages.graphVersionTitle, {
				name,
				version: version.slice(0, SHORT_COMMIT),
			});
}

/** The tab of a changed file: its two versions beside each other, or the one there is. */
export function graphChangeTab(
	intl: IntlShape,
	{ change, versions }: GraphChange,
	place: GraphFilesPlace,
): FileTabChangeInput {
	const { path, type } = change;
	const { from, to } = versions;
	const { rules } = place;
	const before = change.original ?? path;
	const after = sideTitle(intl, path, to, rules);
	if (from === null || type === 'added') {
		return { kind: 'change', left: null, right: sideOf(path, to, place), title: after };
	}
	const earlier = sideTitle(intl, before, from, rules);
	if (type === 'deleted') {
		return { kind: 'change', left: null, right: sideOf(before, from, place), title: earlier };
	}
	return {
		kind: 'change',
		left: sideOf(before, from, place),
		right: sideOf(path, to, place),
		title: intl.formatMessage(sourceControlMessages.graphCompareTitle, {
			from: earlier,
			to: after,
		}),
	};
}

/** The tab of a file as it is after the change; null for one the change deletes. */
export function graphVersionTab(
	intl: IntlShape,
	{ change: { path, type }, versions: { to } }: GraphChange,
	place: GraphFilesPlace,
): FileTabChangeInput | null {
	if (type === 'deleted' || to === null) return null;
	return {
		kind: 'change',
		left: null,
		right: sideOf(path, to, place),
		title: sideTitle(intl, path, to, place.rules),
	};
}

/** The tab that lists every change between two versions; null where one of them is not in Git. */
export function graphChangesTab(
	intl: IntlShape,
	{ from, to }: GraphVersions,
	repository: string,
	subject: string | null,
): FileTabChangeInput | null {
	if (to === null) return null;
	const ref = to.slice(0, SHORT_COMMIT);
	return {
		commit: to,
		kind: 'commit-diff',
		parent: from,
		repository,
		reveal: null,
		title:
			subject === null
				? intl.formatMessage(sourceControlMessages.graphCompareTitle, {
						from: from?.slice(0, SHORT_COMMIT) ?? '',
						to: ref,
					})
				: intl.formatMessage(sourceControlMessages.timelineCommitTitle, { ref, subject }),
	};
}

/** The tab that lists every change a stash holds. */
export function graphStashTab(
	intl: IntlShape,
	{ base, commit, index, message, untracked }: GitGraphStash,
	repository: string,
): FileTabChangeInput {
	return {
		commit,
		kind: 'stash-diff',
		parent: base,
		repository,
		reveal: null,
		title: intl.formatMessage(sourceControlMessages.stashViewTitle, {
			description: message,
			index,
		}),
		untracked,
	};
}
