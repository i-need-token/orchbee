import { gitGraphMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphAwayMachine } from '../../types/git-graph-host';
import { GitGraphNotice } from '../git-graph-notice/GitGraphNotice';
import { GitGraphOutdated } from '../git-graph-outdated/GitGraphOutdated';

interface GitGraphAwayProps {
	readonly away: GraphAwayMachine;
	/** Gives the keys back to the graph: the button goes as soon as it is pressed. */
	readonly onLeave: () => void;
	/** Whether the graph still shows what was read before. */
	readonly read: boolean;
}

function titleOf(
	intl: IntlShape,
	{ connecting, name: machine }: GraphAwayMachine,
	read: boolean,
): string {
	if (machine === null) return intl.formatMessage(gitGraphMessages.awayDeleted);
	if (connecting) return intl.formatMessage(gitGraphMessages.awayConnecting, { machine });
	return intl.formatMessage(read ? gitGraphMessages.awayRead : gitGraphMessages.away, { machine });
}

/** Says that the machine with the repository is not connected, and offers what brings it back. */
export function GitGraphAway({ away, onLeave, read }: GitGraphAwayProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { act, reason } = away;
	const Place = read ? GitGraphOutdated : GitGraphNotice;
	return (
		<Place detail={reason ?? ''} title={titleOf(intl, away, read)}>
			{act === null ? null : (
				<Button
					size='sm'
					variant='secondary'
					onClick={() => {
						onLeave();
						act.onPress();
					}}
				>
					{act.label}
				</Button>
			)}
		</Place>
	);
}
