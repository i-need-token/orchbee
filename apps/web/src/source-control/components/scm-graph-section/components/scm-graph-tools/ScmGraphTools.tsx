import { gitGraphMessages, sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { ViewSectionTool } from '../../../../../view-section';
import type { ScmGitCommands } from '../../../../actions/scmGitActions';
import type { ScmGraphViewActionId } from '../../../../actions/registerScmGraphActions';
import { SCM_GRAPH_ACTION_IDS } from '../../../../actions/scm-graph-action-ids';
import type { ScmGraphState } from '../../../../graph/ScmGraphModel';
import type { ScmGitCommandKind } from '../../../../model/scm-git-command';
import { scmRepositoryNames } from '../../../../model/scm-repository-row';
import type { SourceControlState } from '../../../../model/SourceControlModel';
import { ScmChangesMenu } from '../../../scm-changes-menu/ScmChangesMenu';
import type { ScmGraphCommands } from '../../hooks/useScmGraphCommands';

interface ScmGraphToolsProps {
	readonly commands: ScmGraphCommands;
	readonly gitCommands: ScmGitCommands;
	readonly sourceControl: SourceControlState;
	readonly state: ScmGraphState;
}

/** VS Code's graph title: what it shows, the branch's remote commands, Refresh, and the whole graph. */
export function ScmGraphTools({
	commands,
	gitCommands,
	sourceControl,
	state,
}: ScmGraphToolsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { currentShown, filter, head, repository } = state;
	const repositories = sourceControl.repositories.map(({ summary }) => summary.repository);
	const repositoryName =
		repository === null
			? undefined
			: scmRepositoryNames(
					repositories,
					sourceControl.rules?.separator ?? '/',
					sourceControl.root?.state === 'present' ? sourceControl.root.path : null,
				).get(repository)?.name;
	const filterTool = (): { readonly label: string; readonly text: string } => {
		if (filter === 'all') {
			return {
				label: intl.formatMessage(sourceControlMessages.graphAllReferences),
				text: intl.formatMessage(sourceControlMessages.graphAll),
			};
		}
		const { base, current, remote } = head;
		const references =
			filter === null || filter === 'auto'
				? [current, remote, base].filter((reference) => reference !== null)
				: filter;
		const names = references.map(({ name }) => name);
		const [first = ''] = names;
		const label = names.join(', ');
		if (filter === null || filter === 'auto') {
			const text = intl.formatMessage(sourceControlMessages.graphAuto);
			return { label: label === '' ? text : label, text };
		}
		const text =
			names.length === 1
				? first
				: intl.formatMessage(sourceControlMessages.graphItems, { count: names.length });
		return { label, text };
	};
	const viewTool = (
		id: ScmGraphViewActionId,
		{ icon, label, text }: Pick<Parameters<typeof ViewSectionTool>[0], 'icon' | 'label' | 'text'>,
	): ReactNode => (
		<ViewSectionTool
			disabled={!commands.available(id)}
			icon={icon}
			label={label}
			text={text}
			onPress={() => commands.run(id, 'button')}
		/>
	);
	const gitTool = (
		kind: ScmGitCommandKind,
		icon: Parameters<typeof ViewSectionTool>[0]['icon'],
		offered = true,
	): ReactNode => (
		<ViewSectionTool
			disabled={
				!offered ||
				repository === null ||
				gitCommands.availability(repository, { kind }) !== 'enabled'
			}
			icon={icon}
			label={intl.formatMessage(gitCommands.title({ kind }))}
			onPress={() => {
				if (repository !== null) gitCommands.run(repository, { kind }, 'button');
			}}
		/>
	);
	const openGitGraph = repository === null ? null : commands.openGitGraph(repository);
	return (
		<>
			{repositories.length > 1 && repositoryName !== undefined
				? viewTool(SCM_GRAPH_ACTION_IDS.pickRepository, {
						icon: 'repo',
						label: repositoryName,
						text: repositoryName,
					})
				: null}
			{viewTool(SCM_GRAPH_ACTION_IDS.pickReferences, { icon: 'git-branch', ...filterTool() })}
			{viewTool(SCM_GRAPH_ACTION_IDS.revealCurrent, {
				icon: 'target',
				label: intl.formatMessage(sourceControlMessages.graphRevealCurrent),
			})}
			{gitTool('fetch-all', 'git-fetch')}
			{gitTool('pull', 'repo-pull', currentShown && head.remote !== null)}
			{head.remote === null
				? gitTool('publish', 'cloud-upload')
				: gitTool('push', 'repo-push', currentShown)}
			{viewTool(SCM_GRAPH_ACTION_IDS.refresh, {
				icon: 'refresh',
				label: intl.formatMessage(sourceControlMessages.refresh),
			})}
			{openGitGraph === null ? null : (
				<ViewSectionTool
					icon='git-graph'
					label={intl.formatMessage(gitGraphMessages.open)}
					onPress={() => openGitGraph('button')}
				/>
			)}
			<ScmChangesMenu
				groups={() => [
					{
						kind: 'choice',
						rows: [
							commands.viewRow(SCM_GRAPH_ACTION_IDS.viewAsList, sourceControlMessages.viewAsList),
							commands.viewRow(SCM_GRAPH_ACTION_IDS.viewAsTree, sourceControlMessages.viewAsTree),
						],
					},
				]}
			/>
		</>
	);
}
