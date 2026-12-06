import { useOrchbeeIntl, websiteDesktopMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { offersLinux, offersMacos, type Release } from '../../../../release';
import { Kicker } from '../../../kicker/Kicker';
import { DesktopTray } from '../../../desktop-tray/DesktopTray';
import { DetailDuo } from '../../../detail-duo/DetailDuo';
import styles from './DesktopBackground.module.css';

/**
 * Running in the background: the icon Orchbee always shows and what closing the window does, beside
 * the Windows notification it shows and the notification-area menu, both in the application's own
 * words. While the release offers macOS or Linux, the text names Windows and adds what each does:
 * on Linux the panel icon, which GNOME shows only with its AppIndicator extension; on macOS the
 * menu-bar icon holds the same menu, and Orchbee stays in the Dock
 * (apps/desktop/docs/window-lifecycle.md, Running in the menu bar).
 */
export function DesktopBackground({ release }: { release: Release }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const withMacos = offersMacos(release);
	const withLinux = offersLinux(release);
	return (
		<DetailDuo
			text={
				<>
					<Kicker>{t(messages.backgroundKicker)}</Kicker>
					<h2 className={styles['title']}>{t(messages.backgroundTitle)}</h2>
					<p className={styles['paragraph']}>
						{t(withMacos || withLinux ? messages.backgroundBodyWindows : messages.backgroundBody)}
					</p>
					{withLinux ? <p className={styles['paragraph']}>{t(messages.backgroundLinux)}</p> : null}
					{withMacos ? <p className={styles['paragraph']}>{t(messages.backgroundMacos)}</p> : null}
					<p className={styles['paragraph']}>{t(messages.backgroundQuitAll)}</p>
				</>
			}
			figure={
				<div className={styles['figure']} role='img' aria-label={t(messages.trayFigureLabel)}>
					<DesktopTray
						labels={{ notice: t(messages.trayWhenClosed), menu: t(messages.trayWhenMenu) }}
					/>
				</div>
			}
		/>
	);
}
