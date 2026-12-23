import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { usualRemote } from './graph-points';

/** What teams call the branches that finished work goes into, where the main one is not the only one. */
const LINE_NAMES: ReadonlySet<string> = new Set([
	'dev',
	'develop',
	'development',
	'main',
	'master',
	'trunk',
]);

/**
 * The branches that finished work goes into, the main one first, each as it is here and then as it is
 * on the usual remote. Where none can be told, the branch checked out stands for them.
 */
export function mainLines(history: ReadHistory): readonly (readonly GraphReference[])[] {
	const { all, current, main } = history.references;
	const usual = usualRemote(history);
	const beside = all.filter(
		(reference) =>
			LINE_NAMES.has(reference.local) &&
			!main.includes(reference) &&
			(reference.kind === 'branch' ||
				(reference.kind === 'remote-branch' && reference.remote === usual)),
	);
	const names = [...new Set(beside.map(({ local }) => local))];
	const lines = [main, ...names.map((name) => beside.filter(({ local }) => local === name))].filter(
		(line) => line.length > 0,
	);
	return lines.length === 0 && current !== null ? [[current]] : lines;
}

/** Which of a line's branches has what the others have: the remote one where each has its own. */
export function latestOf(
	{ distances }: ReadHistory,
	line: readonly GraphReference[],
): GraphReference | null {
	const latest = line.find(({ commit }) =>
		line.every((other) => distances.between(other.commit, commit)?.ahead === 0),
	);
	return latest ?? line.at(-1) ?? null;
}
