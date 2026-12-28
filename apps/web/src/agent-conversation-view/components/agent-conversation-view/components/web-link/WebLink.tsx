import type { ReactNode } from 'react';

import { linkEvents } from '../../../../../link-bar';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './WebLink.module.css';

interface WebLinkProps {
	readonly href: string;
	/** Whether the link opens in the person's own browser at once, as a page to sign in on does. */
	readonly inBrowser?: boolean;
	readonly children: ReactNode;
}

/**
 * A link to a web address, which the view follows. It carries the address so that the pointer and the
 * system's menu for links show where it leads.
 */
export function WebLink({ children, href, inBrowser = false }: WebLinkProps): ReactNode {
	const { followLink, ports } = useConversationView();
	const events = linkEvents((choice) => {
		if (inBrowser) ports.openInBrowser(href);
		else followLink(href, choice);
	});
	return (
		<a
			className={styles['link']}
			draggable={false}
			href={href}
			onAuxClick={events.onAuxClick}
			onClick={events.onClick}
			onKeyDown={events.onKeyDown}
			onMouseDown={events.onMouseDown}
		>
			{children}
		</a>
	);
}
