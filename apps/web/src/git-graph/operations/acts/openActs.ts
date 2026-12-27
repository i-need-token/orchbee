import type { ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import { COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import { webPage } from '../facts/webPage';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import { targetPoint } from '../utils/graph-act-targets';

/** The text that names what a menu was opened on, for elsewhere. */
function nameOf(git: GraphGit, target: GraphActTarget): string {
	switch (target.kind) {
		case 'commit':
		case 'stash':
			return target.commit;
		case 'commits':
			return target.commits.join('\n');
		case 'reference':
			return git.history?.references.byName.get(target.name)?.short ?? '';
		case 'worktree':
			return target.path;
		default:
			return '';
	}
}

/** The acts that only show or copy something. */
export function openActs(
	git: GraphGit,
): Pick<
	GraphActRuns,
	| 'compare'
	| 'compare-branch'
	| 'copy-link'
	| 'copy-message'
	| 'copy-name'
	| 'open-web'
	| 'show-tag'
> {
	const { host, model, repository } = git;

	const copy = async (text: string): Promise<ActionResult<void>> => {
		if (text === '') return UNCHANGED;
		return (await host.copyText(text))
			? COMPLETED
			: git.tell(gitGraphOperationsMessages.failureCopy, 'error');
	};

	const pageOf = (target: GraphActTarget): string | null => {
		const point = git.history === null ? null : targetPoint(git.history, target);
		return git.history === null || point === null
			? null
			: (webPage(git.history, point)?.url ?? null);
	};

	return {
		compare: (_context, target) => {
			if (target.kind === 'commits') {
				const index = git.history?.index;
				const [to, from] = [...target.commits].sort(
					(one, other) => (index?.rowOf(one) ?? 0) - (index?.rowOf(other) ?? 0),
				);
				if (from === undefined || to === undefined) return Promise.resolve(UNCHANGED);
				// Always from the older one to the later one, whichever was chosen first.
				model.compare(from, to);
				return Promise.resolve(COMPLETED);
			}
			const point = git.history === null ? null : targetPoint(git.history, target);
			if (point === null) return Promise.resolve(UNCHANGED);
			model.compare(point.commit, null);
			return Promise.resolve(COMPLETED);
		},
		'compare-branch': (_context, target) => {
			const point = git.history === null ? null : targetPoint(git.history, target);
			const from = git.history?.graph.head.commit ?? null;
			if (point === null || from === null) return Promise.resolve(UNCHANGED);
			model.compare(from, point.commit);
			return Promise.resolve(COMPLETED);
		},
		'copy-link': (_context, target) => copy(pageOf(target) ?? ''),
		'copy-message': async ({ signal }, target) => {
			if (target.kind !== 'commit') return UNCHANGED;
			const { commit } = target;
			const details = await git.session.git.commitDetails({ commit, repository }, signal);
			return details.kind === 'ok'
				? copy(details.value.message.trimEnd())
				: git.settle(details.error);
		},
		'copy-name': (_context, target) => copy(nameOf(git, target)),
		'open-web': (_context, target) => {
			const page = pageOf(target);
			if (page === null || host.openLink === null) return Promise.resolve(UNCHANGED);
			host.openLink(page);
			return Promise.resolve(COMPLETED);
		},
		'show-tag': (_context, target) => {
			const { history } = git;
			const tag = history === null ? null : (targetPoint(history, target)?.reference ?? null);
			if (tag?.kind !== 'tag') return Promise.resolve(UNCHANGED);
			model.showTag(tag.name);
			return Promise.resolve(COMPLETED);
		},
	};
}
