import { agentConversationPageMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { CopyButton } from '../../../../../copy-button/CopyButton';
import { WebLink } from '../../../../../web-link/WebLink';
import type { PageLink } from '../../types/page-layout';
import { linkWords } from '../../utils/page-words';
import styles from './PageWebLink.module.css';

interface PageWebLinkProps {
	readonly link: PageLink;
}

/**
 * A page on the web that a page of the Agent's points to, by its name. A bare address is one to sign
 * in on: it goes by its host, opens in the person's own browser, where their account is, and can be
 * copied to open it in another.
 */
export function PageWebLink({ link: { href, label } }: PageWebLinkProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (label !== null) {
		const words = linkWords(label);
		return <WebLink href={href}>{words === null ? label : intl.formatMessage(words)}</WebLink>;
	}
	const host = URL.canParse(href) ? new URL(href).host : href;
	return (
		<span className={styles['address']}>
			<WebLink href={href} inBrowser>
				{intl.formatMessage(messages.openSite, { host })}
			</WebLink>
			<CopyButton label={intl.formatMessage(messages.copyAddress)} text={() => href} />
		</span>
	);
}
