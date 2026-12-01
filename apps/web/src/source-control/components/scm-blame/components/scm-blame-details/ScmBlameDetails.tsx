import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import type { FileWorkspaceSession, GitLogCommit } from '../../../../../file-session';
import { readScmCommit } from '../../../../blame/readScmCommit';
import { readScmCommitPage } from '../../../../blame/readScmCommitPage';
import type { ScmCommittedLine } from '../../../../blame/ScmBlameModel';
import { scmShortCommit } from '../../../../utils/scm-ref-entries';
import { ScmCommitDetails } from '../../../scm-commit-details/ScmCommitDetails';
import type { ScmBlameCommands } from '../../hooks/useScmBlameCommands';

interface ScmBlameDetailsProps {
	readonly commands: ScmBlameCommands;
	readonly line: ScmCommittedLine;
	/** Whether pages open in the person's browser. */
	readonly opensPages: boolean;
	readonly session: FileWorkspaceSession;
}

/** VS Code's hover of a blamed line: its commit, as blame names it until the log says the rest. */
export function ScmBlameDetails({
	commands,
	line,
	opensPages,
	session: { git },
}: ScmBlameDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [logged, setLogged] = useState<GitLogCommit | null>(null);
	const [gitHub, setGitHub] = useState<string | null>(null);
	const { authorEmail, authorName, authorTimeMs, commit, summary } = line.commit;
	const { repository } = line;
	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		void readScmCommit(git, { commit, repository }, signal).then((read) => {
			if (!signal.aborted && read.kind === 'ok') setLogged(read.value);
		});
		if (opensPages) {
			void readScmCommitPage(git, { commit, repository }, signal).then((page) => {
				if (!signal.aborted) setGitHub(page);
			});
		}
		return () => controller.abort();
	}, [commit, git, opensPages, repository]);
	const openOnGitHub = intl.formatMessage(sourceControlMessages.timelineOpenOnGitHub);
	return (
		<ScmCommitDetails
			author={authorName}
			commands={[
				{
					icon: 'git-commit',
					label: intl.formatMessage(sourceControlMessages.timelineOpenCommit),
					onRun: () => commands.openCommit(line),
					text: scmShortCommit(commit),
				},
				{
					icon: 'copy',
					label: intl.formatMessage(sourceControlMessages.timelineCopyHash),
					onRun: () => commands.copyHash(line),
					text: null,
				},
				...(gitHub === null
					? []
					: [
							{
								icon: null,
								label: openOnGitHub,
								onRun: () => commands.openOnGitHub(line, gitHub),
								text: openOnGitHub,
							},
						]),
			]}
			message={logged?.message ?? summary}
			statistics={logged?.statistics ?? null}
			timestamp={authorTimeMs}
			onMail={opensPages && authorEmail !== '' ? () => commands.writeToAuthor(authorEmail) : null}
		/>
	);
}
