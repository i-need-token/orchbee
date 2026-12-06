import {
	useOrchbeeIntl,
	websiteShellMessages as messages,
	type OrchbeeLocale,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { pagePath } from '../../pages';
import { BUILD_GUIDE_URL, type Release } from '../../release';
import { LinkButton } from '../link-button/LinkButton';
import styles from './GetOrchbee.module.css';

// A client page's call to action. Once a release is published it is the Download button that opens the
// download dialog, where every way to get Orchbee is, and leads to the home page's install section without
// script. Before a release it leads to the source build.
export function GetOrchbee({
	locale,
	release,
}: {
	locale: OrchbeeLocale;
	release: Release;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['actions']}>
			{release.published ? (
				<LinkButton href={`${pagePath('home', locale)}#install`} icon='download' downloadTrigger>
					{t(messages.navDownload)}
				</LinkButton>
			) : (
				<LinkButton href={BUILD_GUIDE_URL}>{t(messages.getSource)}</LinkButton>
			)}
		</div>
	);
}
