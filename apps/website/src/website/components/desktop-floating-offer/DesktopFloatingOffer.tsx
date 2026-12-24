import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../codicon/Codicon';
import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './DesktopFloatingOffer.module.css';

/**
 * Where a drag finds the floating window while there is none: a small empty window at the top right of
 * the main area that says what it is. Its words are product chrome and follow the page language.
 */
export function DesktopFloatingOffer({ cue }: { cue: Cue }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<span className={styles['offer']} data-cue={cueOf(cue)}>
			<Codicon name='open-in-window' />
			{t(workbenchMessages.floatingWindowLabel)}
		</span>
	);
}
