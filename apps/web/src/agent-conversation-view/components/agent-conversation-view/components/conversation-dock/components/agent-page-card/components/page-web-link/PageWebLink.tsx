import { agentConversationPageMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { CopyButton } from '../../../../../copy-button/CopyButton';
import { WebLink } from '../../../../../web-link/WebLink';
import type { PageLink } from '../../types/page-layout';
import { linkWords } from '../../utils/page-words';
import styles from './PageWebLink.module.css';

interface PageWebLinkProps {
	readonly link: PageLink;
	readonly openLink: (href: string) => void;
}

/**
 * A page on the web that a page of the Agent's points to, by its name. A bare address goes by its
 * host, and can be copied to open it in another browser, such as one that is signed in.
 */
export function PageWebLink({ link: { href, label }, openLink }: PageWebLinkProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (label !== null) {
		const words = linkWords(label);
		return (
			<WebLink href={href} openLink={openLink}>
				{words === null ? label : intl.formatMessage(words)}
			</WebLink>
		);
	}
	const host = URL.canParse(href) ? new URL(href).host : href;
	return (
		<span className={styles['address']}>
			<WebLink href={href} openLink={openLink}>
				{intl.formatMessage(messages.openSite, { host })}
			</WebLink>
			<CopyButton label={intl.formatMessage(messages.copyAddress)} text={() => href} />
		</span>
	);
}
