import { useOrchbeeIntl, websiteProductMessages, websiteShellMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { initialPanelLayout } from '../panel-tree/panel-tree';
import { PanelTree, type PanelLeafProps } from '../panel-tree/PanelTree';
import { TuiPanel } from '../tui-panel/TuiPanel';
import { TuiTabStrip } from '../tui-tab-strip/TuiTabStrip';
import { TuiWindow } from '../tui-window/TuiWindow';
import styles from './PanelPlayTerminalInterface.module.css';

function TerminalPanel({ id, focus, alone, zoomed, rows }: PanelLeafProps): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<TuiPanel
			title='Zsh'
			focus={focus}
			alone={alone}
			zoomed={zoomed}
			zoomBadge={t(websiteShellMessages.panelPlayMaximized)}
			rows={rows}
			bind={{ rows: 'panel' }}
			leaf={id}
		/>
	);
}

/**
 * The terminal interface of a PanelPlay: one Zsh Tab whose Panels come from a PanelTree,
 * drawn in the starting layout. Place it as the PanelPlay's `window`.
 */
export function PanelPlayTerminalInterface(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<TuiWindow label={t(websiteProductMessages.terminalInterface)} size='play'>
			<TuiTabStrip title='Zsh' />
			<div className={styles['panels']}>
				<PanelTree layout={initialPanelLayout()} Leaf={TerminalPanel} />
			</div>
		</TuiWindow>
	);
}
