import { resolveOrchbeeLocale, type IntlShape } from '@orchbee/i18n';

import type { FileOverlayChange, FileOverlayChanges, FileTabChange } from '../../file-overlay';
import {
	filePathKey,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
} from '../../file-session';
import { scmNameComparer } from '../utils/scmNameComparer';
import { scmRelativeFolder } from '../utils/scmRelativeFolder';
import { scmChangeOpening, scmChangeSides } from './scm-change-sides';
import type { ScmGroupId, ScmResource } from './scm-resource';
import { comparePaths } from './scm-tree';
import { scmWorkspaceOf } from './scmWorkspaceOf';
import type { ScmWorkspace, ScmWorkspaceState } from './ScmWorkspace';

/** The groups VS Code's Open Changes looks through for a file's change, in its order. */
const OPEN_CHANGES_GROUPS: readonly ScmGroupId[] = ['workingTree', 'index', 'merge'];

/** What a repository that is no longer listed has, as VS Code's multi-diff then lists nothing. */
const NO_CHANGES: readonly FileOverlayChange[] = [];

interface ListedGroup {
	readonly resources: readonly ScmResource[];
	readonly rules: FilePathRules;
	readonly value: readonly FileOverlayChange[];
}

interface FileChanges {
	readonly byKey: Map<string, FileTabChange | null>;
	readonly rules: FilePathRules;
	readonly state: ScmWorkspaceState;
}

/** A file's first change in VS Code's group order, with the repository that lists it. */
function findChange(
	state: ScmWorkspaceState,
	key: string,
	rules: FilePathRules,
): { readonly repository: string; readonly resource: ScmResource } | null {
	for (const group of OPEN_CHANGES_GROUPS) {
		for (const { groups, summary } of state.repositories) {
			const resource = groups?.[group].find(({ path }) => filePathKey(path, rules) === key);
			if (resource !== undefined) return { repository: summary.repository, resource };
		}
	}
	return null;
}

/**
 * The overlay's view of the session's one Source Control state. It reads the rows and follows the
 * Workspace's path rules while any tab follows it, and keeps each answer while the rows and rules it
 * came from stay the same, so a tab gets the same list until something in it changes.
 */
class ScmOverlayChanges implements FileOverlayChanges {
	readonly #compareNames: (one: string, other: string) => number;
	#files: FileChanges | null = null;
	readonly #groups = new Map<string, ListedGroup>();
	readonly #intl: IntlShape;
	readonly #listeners = new Set<() => void>();
	#rules: FilePathRules | null = null;
	readonly #session: FileWorkspaceSession;
	#stop: (() => void) | null = null;
	readonly #workspace: ScmWorkspace;

	constructor(session: FileWorkspaceSession, intl: IntlShape) {
		this.#compareNames = scmNameComparer(resolveOrchbeeLocale([intl.locale]));
		this.#intl = intl;
		this.#session = session;
		this.#workspace = scmWorkspaceOf(session.git);
	}

	change(resource: FileResource): FileTabChange | null {
		const rules = this.#rules;
		if (rules === null) return null;
		const { state } = this.#workspace;
		if (this.#files?.state !== state || this.#files.rules !== rules) {
			this.#files = { byKey: new Map(), rules, state };
		}
		const { byKey } = this.#files;
		const known = byKey.get(resource.key);
		if (known !== undefined) return known;
		const found = findChange(state, resource.key, rules);
		const opening =
			found === null ? null : scmChangeOpening(found.resource, found.repository, rules, this.#intl);
		const change = opening !== null && 'change' in opening ? opening.change : null;
		byKey.set(resource.key, change);
		return change;
	}

	group(repository: string, group: ScmGroupId): readonly FileOverlayChange[] | null {
		const rules = this.#rules;
		const { repositories, summary } = this.#workspace.state;
		if (rules === null || summary === null) return null;
		const listed = repositories.find((each) => each.summary.repository === repository);
		if (listed === undefined) return NO_CHANGES;
		// Null until the repository's rows are first read.
		const resources = listed.groups?.[group];
		if (resources === undefined) return null;
		const id = `${group}\0${repository}`;
		const known = this.#groups.get(id);
		if (known?.resources === resources && known.rules === rules) return known.value;
		const { separator } = rules;
		// VS Code's multi-diff lists a group's resources by `comparePaths` of their paths; a change
		// with neither side, as one both branches deleted, has nothing to compare.
		const value = [...resources]
			.sort((one, other) => comparePaths(one.path, other.path, separator, this.#compareNames))
			.flatMap((resource): FileOverlayChange[] => {
				const { path } = resource;
				const { modified, original } = scmChangeSides(resource, repository, rules);
				if (modified === null && original === null) return [];
				return [
					{
						description: scmRelativeFolder(path, repository, separator),
						modified,
						name: path.slice(path.lastIndexOf(separator) + 1),
						original,
						path,
					},
				];
			});
		this.#groups.set(id, { resources, rules, value });
		return value;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		if (this.#stop === null) {
			const notify = (): void => {
				for (const each of this.#listeners) each();
			};
			const unobserve = this.#workspace.observe(notify, { status: true });
			const unfollow = this.#session.subscribe((event) => {
				if (event.kind !== 'snapshot' || event.rules === this.#rules) return;
				this.#rules = event.rules;
				notify();
			});
			this.#stop = () => {
				unobserve();
				unfollow();
			};
		}
		return () => {
			if (!this.#listeners.delete(listener) || this.#listeners.size > 0) return;
			this.#stop?.();
			this.#stop = null;
		};
	};
}

/**
 * Source Control's changes in a session for the overlay's tabs, titled and ordered for `intl`'s
 * locale. Each call answers from the session's one Source Control state.
 */
export function scmOverlayChanges(
	session: FileWorkspaceSession,
	intl: IntlShape,
): FileOverlayChanges {
	return new ScmOverlayChanges(session, intl);
}
