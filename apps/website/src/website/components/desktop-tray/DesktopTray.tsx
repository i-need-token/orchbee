import { agentObservationMessages, desktopTrayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import styles from './DesktopTray.module.css';

// What the notice shows after the window closed.
const TERMINALS = 3;

// The state badge of the notification-area icon: a pointy-top hexagon in the lower-right corner of
// the mark, outlined in the mark's ink (TRAY_STATUS_HEXAGON in scripts/brand-assets.mjs, which
// renders the icons the application shows).
const STATE_HEXAGON = 'M760 520 967.8 640V880L760 1000 552.2 880V640Z';
const STATE_OUTLINE = 48;

/** The mark as the notification-area icon draws it, with the attention badge. */
function TrayIcon(): ReactElement {
	return (
		<span className={styles['trayIcon']}>
			<img className={styles['mark']} src='/icon.svg' alt='' width='18' height='18' />
			<svg className={styles['badge']} viewBox='0 0 1024 1024' aria-hidden='true'>
				<path d={STATE_HEXAGON} strokeWidth={STATE_OUTLINE} strokeLinejoin='round' />
			</svg>
		</span>
	);
}

/**
 * A corner of a Windows desktop while Orchbee runs without its window: the notice it shows when the
 * window closes and the menu of its notification-area icon, in the application's own words, over
 * the taskbar that holds the icon. `labels`, when given, names each of the two above it. The corner
 * keeps a gutter at its sides and top, and the taskbar runs across the whole width at its foot.
 */
export function DesktopTray({
	labels,
}: {
	labels?: { readonly notice: string; readonly menu: string };
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['tray']}>
			{labels === undefined ? null : <p className={styles['label']}>{labels.notice}</p>}
			<div className={styles['notice']}>
				<img className={styles['mark']} src='/icon.svg' alt='' width='18' height='18' />
				<div>
					<b>{t(desktopTrayMessages.noticeTitle, { application: 'Orchbee' })}</b>
					<span>{t(desktopTrayMessages.noticeBody, { terminals: TERMINALS })}</span>
				</div>
			</div>
			{labels === undefined ? null : <p className={styles['label']}>{labels.menu}</p>}
			<div className={styles['menu']}>
				<span className={styles['current']}>
					{t(desktopTrayMessages.agent, {
						name: t(agentObservationMessages.providerCodex),
						status: t(agentObservationMessages.statusNeedsAttention),
					})}
				</span>
				<i className={styles['rule']} />
				<span>{t(desktopTrayMessages.open)}</span>
				<i className={styles['rule']} />
				<span>{t(desktopTrayMessages.quitAll)}</span>
				<span>{t(desktopTrayMessages.quitKeepRunning)}</span>
			</div>
			<div className={styles['taskbar']}>
				<i className={styles['chevron']} />
				<span className={styles['currentIcon']}>
					<TrayIcon />
				</span>
				<span>10:24</span>
			</div>
		</div>
	);
}
