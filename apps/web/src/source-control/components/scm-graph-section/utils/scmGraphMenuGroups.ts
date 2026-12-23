import {
	gitGraphMessages,
	sourceControlMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import { GIT_GRAPH_ACTION_IDS } from '../../../../git-graph-actions';
import type {
	ScmGraphGitCommandKind,
	ScmGraphGitCommands,
} from '../../../actions/scm-graph-git-actions';
import { SCM_COMMIT_ACTION_IDS } from '../../../actions/scm-commit-action-ids';
import { SCM_GRAPH_ACTION_IDS } from '../../../actions/scm-graph-action-ids';
import type { ScmGraphDecoration } from '../../../graph/scm-graph-references';
import type { ScmGraphEntry } from '../../../graph/scm-graph-tree';
import type {
	SourceControlMenuCommand,
	SourceControlMenuGroup,
	SourceControlMenuRow,
} from '../../../types/source-control-menu';
import type { ScmGraphCommands } from '../hooks/useScmGraphCommands';

interface ScmGraphMenuOptions {
	readonly commands: ScmGraphCommands;
	readonly entry: ScmGraphEntry;
	readonly gitCommands: ScmGraphGitCommands;
	/** The repository's page on GitHub, where pages open; null without one. */
	readonly gitHub: string | null;
	readonly intl: IntlShape;
}

/** The kinds of references in the order VS Code's submenus list them. */
const KINDS: readonly ScmGraphDecoration['kind'][] = ['head', 'remote-head', 'tag'];

function rows(list: readonly SourceControlMenuRow[]): readonly SourceControlMenuGroup[] {
	return list.length === 0 ? [] : [{ kind: 'rows', rows: list }];
}

/**
 * VS Code's menu of a commit in its graph, with a way to the commit in the Git graph. A submenu lists
 * the references on the commit its command acts on, and stays away without one; the incoming and
 * outgoing changes have no menu.
 */
export function scmGraphMenuGroups({
	commands,
	entry,
	gitCommands,
	gitHub,
	intl,
}: ScmGraphMenuOptions): readonly SourceControlMenuGroup[] {
	const { commit, repository, row } = entry;
	if (commit === null) return [];
	const hash = commit.commit;
	const gitRow = (
		kind: ScmGraphGitCommandKind,
		reference?: ScmGraphDecoration,
	): readonly SourceControlMenuCommand[] => {
		const command = { commit: hash, kind, reference: reference?.id, repository };
		const availability = gitCommands.availability(command);
		if (availability === 'hidden') return [];
		return [
			{
				checked: false,
				disabled: availability === 'disabled',
				id: reference?.id ?? kind,
				label: reference?.name ?? intl.formatMessage(gitCommands.title(kind)),
				onSelect: () => {
					gitCommands.run(command, 'menu');
				},
			},
		];
	};
	const submenu = (
		kind: ScmGraphGitCommandKind,
		kinds: readonly ScmGraphDecoration['kind'][],
	): readonly SourceControlMenuRow[] => {
		const groups = kinds.flatMap((each) =>
			rows(
				row.references
					.filter((reference) => reference.kind === each)
					.sort((one, other) => one.name.localeCompare(other.name))
					.flatMap((reference) => gitRow(kind, reference)),
			),
		);
		return groups.length === 0
			? []
			: [{ groups, id: kind, label: intl.formatMessage(gitCommands.title(kind)) }];
	};
	const commitRow = (
		id: string,
		title: MessageDescriptor,
		onSelect: () => void,
	): SourceControlMenuCommand => ({
		checked: false,
		disabled: false,
		id,
		label: intl.formatMessage(title),
		onSelect,
	});
	const entryRow = (
		id: Parameters<ScmGraphCommands['entryRow']>[0],
		title: MessageDescriptor,
	): SourceControlMenuCommand => commands.entryRow(id, title, entry);
	const showInGitGraph = commands.openGitGraph(repository, hash);
	return [
		...rows([
			entryRow(SCM_GRAPH_ACTION_IDS.openChanges, sourceControlMessages.timelineOpenChanges),
			...(showInGitGraph === null
				? []
				: [
						commitRow(GIT_GRAPH_ACTION_IDS.open, gitGraphMessages.showIn, () =>
							showInGitGraph('menu'),
						),
					]),
			...(gitHub === null
				? []
				: [
						commitRow(
							SCM_COMMIT_ACTION_IDS.openOnGitHub,
							sourceControlMessages.timelineOpenOnGitHub,
							() => commands.openOnGitHub(hash, gitHub, 'menu'),
						),
					]),
		]),
		...rows([...submenu('checkout', KINDS), ...gitRow('checkout-detached')]),
		...rows([...gitRow('create-branch'), ...submenu('delete-branch', ['head', 'remote-head'])]),
		...rows([...gitRow('create-tag'), ...submenu('delete-tag', ['tag'])]),
		...rows(gitRow('cherry-pick')),
		...rows([
			entryRow(
				SCM_GRAPH_ACTION_IDS.compareWithRemote,
				sourceControlMessages.graphCompareWithRemote,
			),
			entryRow(
				SCM_GRAPH_ACTION_IDS.compareWithMergeBase,
				sourceControlMessages.graphCompareWithMergeBase,
			),
			entryRow(SCM_GRAPH_ACTION_IDS.compareWith, sourceControlMessages.graphCompareWith),
		]),
		...rows([
			commitRow(SCM_COMMIT_ACTION_IDS.copyHash, sourceControlMessages.timelineCopyHash, () =>
				commands.copyHash(hash, 'menu'),
			),
			commitRow(SCM_COMMIT_ACTION_IDS.copyMessage, sourceControlMessages.timelineCopyMessage, () =>
				commands.copyMessage(commit.message, 'menu'),
			),
		]),
	];
}
