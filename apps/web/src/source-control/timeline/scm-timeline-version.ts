import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileChangeSide } from '../../file-overlay';

/** How long a hash of a repository that names its objects by SHA-256 is. */
const SHA256_LENGTH = 64;

/** A version of the timeline's file: in a commit, by its whole hash, or in the index. */
export interface ScmTimelineVersion {
	/** The key of the file the timeline is of. */
	readonly key: string;
	/** The timeline's file's name, which titles what its versions open. */
	readonly name: string;
	/** The file's key and path at this version, which another name then may make another. */
	readonly pathKey: string;
	readonly path: string;
	readonly ref: string;
	readonly repository: string;
}

/** A commit's hash as VS Code's timeline shortens it. */
export function scmShortHash(hash: string): string {
	return hash.slice(0, 8);
}

/** The hash of the tree that holds nothing, which names what is before a file's first commit. */
export function scmEmptyTree(hash: string): string {
	return hash.length === SHA256_LENGTH
		? '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321'
		: '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
}

/** A version as one side of a change. */
export function scmTimelineSide({
	path,
	pathKey,
	ref,
	repository,
}: ScmTimelineVersion): FileChangeSide {
	return { kind: 'git', ref, repository, resource: { key: pathKey, path } };
}

/** The title of one side of a compare, as VS Code writes it. */
function versionTitle(intl: IntlShape, { name, ref }: ScmTimelineVersion): string {
	return ref === 'index'
		? intl.formatMessage(sourceControlMessages.changeTitle, { name, version: 'index' })
		: intl.formatMessage(sourceControlMessages.timelineVersionTitle, {
				name,
				ref: scmShortHash(ref),
			});
}

/** The title of a diff of two versions, as VS Code's Compare with Selected writes it. */
export function scmTimelineCompareTitle(
	intl: IntlShape,
	left: ScmTimelineVersion,
	right: ScmTimelineVersion,
): string {
	return intl.formatMessage(sourceControlMessages.timelineCompareTitle, {
		left: versionTitle(intl, left),
		right: versionTitle(intl, right),
	});
}
