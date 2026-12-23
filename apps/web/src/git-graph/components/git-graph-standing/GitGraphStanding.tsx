import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { FileError } from '../../../file-session';
import type { GraphAwayMachine } from '../../types/git-graph-host';
import { GitGraphAway } from '../git-graph-away/GitGraphAway';
import { GitGraphOutdated } from '../git-graph-outdated/GitGraphOutdated';

interface GitGraphStandingProps {
	readonly away: GraphAwayMachine | null;
	/** Why the history could not be read last; null while it could. */
	readonly error: FileError | null;
	/** Whether no session shows the repository any more. */
	readonly gone: boolean;
	/** Gives the keys back to the graph. */
	readonly onLeave: () => void;
	readonly onRetry: () => void;
	/** The repository's top folder. */
	readonly repository: string;
}

/** Says above the graph why it may not be the latest: what shows was read before. */
export function GitGraphStanding({
	away,
	error,
	gone,
	onLeave,
	onRetry,
	repository,
}: GitGraphStandingProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (away !== null) return <GitGraphAway read away={away} onLeave={onLeave} />;
	if (gone) {
		return (
			<GitGraphOutdated
				detail=''
				title={intl.formatMessage(gitGraphMessages.gone, { path: repository })}
			/>
		);
	}
	return error === null ? null : (
		<GitGraphOutdated
			detail={error.detail ?? ''}
			title={intl.formatMessage(gitGraphMessages.outdated)}
		>
			<Button size='sm' variant='secondary' onClick={onRetry}>
				{intl.formatMessage(gitGraphMessages.retry)}
			</Button>
		</GitGraphOutdated>
	);
}
