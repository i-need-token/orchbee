import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './GitGraphEnd.module.css';

interface GitGraphEndProps {
	/** How many commits were read. */
	readonly count: number;
	/** Reads older ones; null where there are none, or no more are read. */
	readonly onOlder: (() => void) | null;
	/** How many matches of a search show alone where there are more; null for no such limit. */
	readonly matches: number | null;
	/** Whether older commits were left out. */
	readonly older: boolean;
	/** Whether the repository itself lacks older commits. */
	readonly shallow: boolean;
}

/** What the end of the list says where the history goes on beyond it; nothing where it does not. */
export function GitGraphEnd({
	count,
	matches,
	older,
	onOlder,
	shallow,
}: GitGraphEndProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (matches !== null) {
		return (
			<div className={styles['root']}>
				{intl.formatMessage(gitGraphMessages.onlyNewest, { count: matches })}
			</div>
		);
	}
	if (!older && !shallow) return null;
	return (
		<div className={styles['root']}>
			{older
				? intl.formatMessage(gitGraphMessages.older, { count })
				: intl.formatMessage(gitGraphMessages.shallow)}
			{older && onOlder !== null ? (
				<Button size='xs' variant='secondary' onClick={onOlder}>
					{intl.formatMessage(gitGraphMessages.showOlder)}
				</Button>
			) : null}
		</div>
	);
}
