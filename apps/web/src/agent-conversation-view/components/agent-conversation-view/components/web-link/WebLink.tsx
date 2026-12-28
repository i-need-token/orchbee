import type { ReactNode } from 'react';

import { linkEvents } from '../../../../../link-bar';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './WebLink.module.css';

interface WebLinkProps {
	readonly href: string;
	readonly children: ReactNode;
}

/**
 * A link to a web address, which the view follows. It carries the address so that the pointer and the
 * system's menu for links show where it leads.
 */
export function WebLink({ children, href }: WebLinkProps): ReactNode {
	const { followLink } = useConversationView();
	const events = linkEvents((choice) => followLink(href, choice));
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
