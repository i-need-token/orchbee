import { describe, expect, it } from 'vitest';

import type { FileChangeSide } from '../../../file-overlay';
import type { FilePathRules } from '../../../file-session';
import { scmChangeSides } from '../scm-change-sides';
import type { ScmGroupId, ScmResourceStatus } from '../scm-resource';

const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };

const name = (side: FileChangeSide | null): string =>
	side === null ? '-' : `${side.kind === 'git' ? side.ref : side.kind}:${side.resource.path}`;

/** A change's sides as `left right | original modified`, each a version and its path, or `-`. */
function sides(
	status: ScmResourceStatus,
	original: string | null = null,
	submoduleIn: ScmGroupId | null = null,
): string {
	const resource = {
		group: submoduleIn ?? 'workingTree',
		original,
		path: '/r/a',
		status,
		submodule: submoduleIn !== null,
	};
	const { left, modified, original: before, right } = scmChangeSides(resource, '/r', RULES);
	return `${name(left)} ${name(right)} | ${name(before)} ${name(modified)}`;
}

// The expectations follow VS Code's Git `ResourceCommandResolver`: `getLeftResource`,
// `getRightResource` and `getResources`, with its `~` read as the index.
describe('scmChangeSides', () => {
	it("compares what VS Code's Git compares, and lists a deletion's last version or a submodule's diff alone", () => {
		expect({
			added: sides('index-added'),
			bothAdded: sides('both-added'),
			bothDeleted: sides('both-deleted'),
			bothModified: sides('both-modified'),
			copied: sides('index-copied', '/r/source'),
			deleted: sides('deleted'),
			ignored: sides('ignored'),
			indexDeleted: sides('index-deleted'),
			indexModified: sides('index-modified'),
			intentToAdd: sides('intent-to-add'),
			intentToRename: sides('intent-to-rename', '/r/old'),
			modified: sides('modified'),
			renamed: sides('index-renamed', '/r/old'),
			stagedSubmodule: sides('index-modified', null, 'index'),
			submodule: sides('modified', null, 'workingTree'),
			typeChanged: sides('type-changed'),
			untracked: sides('untracked'),
		}).toEqual({
			added: '- index:/r/a | - index:/r/a',
			bothAdded: '- file:/r/a | - file:/r/a',
			bothDeleted: '- - | - -',
			bothModified: '- file:/r/a | - file:/r/a',
			copied: '- index:/r/a | - index:/r/a',
			deleted: '- HEAD:/r/a | HEAD:/r/a -',
			ignored: '- file:/r/a | - file:/r/a',
			indexDeleted: '- HEAD:/r/a | HEAD:/r/a -',
			indexModified: 'HEAD:/r/a index:/r/a | HEAD:/r/a index:/r/a',
			intentToAdd: '- file:/r/a | - file:/r/a',
			intentToRename: 'HEAD:/r/old file:/r/a | HEAD:/r/old file:/r/a',
			modified: 'index:/r/a file:/r/a | index:/r/a file:/r/a',
			renamed: 'HEAD:/r/old index:/r/a | HEAD:/r/old index:/r/a',
			stagedSubmodule: '- submodule-index:/r/a | - submodule-index:/r/a',
			submodule: '- submodule-worktree:/r/a | - submodule-worktree:/r/a',
			typeChanged: 'HEAD:/r/a file:/r/a | HEAD:/r/a file:/r/a',
			untracked: '- file:/r/a | - file:/r/a',
		});
	});
});
