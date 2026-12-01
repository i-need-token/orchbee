import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { SCM_GRAPH_ACTION_IDS } from '../../../../actions/scm-graph-action-ids';
import { scmGraphReferenceLabels } from '../../../../graph/scm-graph-labels';
import type { ScmGraphEntry } from '../../../../graph/scm-graph-tree';
import { scmShortCommit } from '../../../../utils/scm-ref-entries';
import { ScmCommitDetails } from '../../../scm-commit-details/ScmCommitDetails';
import type { ScmGraphCommands } from '../../hooks/useScmGraphCommands';
import { ScmGraphBadge } from '../scm-graph-badge/ScmGraphBadge';

interface ScmGraphDetailsProps {
	readonly commands: ScmGraphCommands;
	readonly entry: ScmGraphEntry;
	/** The repository's page on GitHub, where pages open; null without one. */
	readonly gitHub: string | null;
	/** Whether pages open. */
	readonly opensPages: boolean;
}

/** VS Code's hover of a commit in its graph. */
export function ScmGraphDetails({
	commands,
	entry,
	gitHub,
	opensPages,
}: ScmGraphDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { commit, row } = entry;
	if (commit === null) return null;
	const { authorEmail, authorName, authorTimeMs, commit: hash, message, statistics } = commit;
	const labels = scmGraphReferenceLabels(row.references);
	const openOnGitHub = intl.formatMessage(sourceControlMessages.timelineOpenOnGitHub);
	return (
		<ScmCommitDetails
			author={authorName}
			commands={[
				{
					icon: 'git-commit',
					label: intl.formatMessage(sourceControlMessages.timelineOpenCommit),
					onRun: () => commands.runOn(SCM_GRAPH_ACTION_IDS.openChanges, entry, 'button'),
					text: scmShortCommit(hash),
				},
				{
					icon: 'copy',
					label: intl.formatMessage(sourceControlMessages.timelineCopyHash),
					onRun: () => commands.copyHash(hash, 'button'),
					text: null,
				},
				...(gitHub === null
					? []
					: [
							{
								icon: null,
								label: openOnGitHub,
								onRun: () => commands.openOnGitHub(hash, gitHub, 'button'),
								text: openOnGitHub,
							},
						]),
			]}
			message={message}
			references={
				labels.length === 0
					? null
					: labels.map((label) => (
							<ScmGraphBadge
								clipped={false}
								key={`${label.icon} ${label.name ?? ''}`}
								label={label}
							/>
						))
			}
			statistics={statistics}
			timestamp={authorTimeMs}
			onMail={opensPages && authorEmail !== '' ? () => commands.writeToAuthor(authorEmail) : null}
		/>
	);
}
