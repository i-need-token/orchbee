import type { MouseEvent, ReactNode } from 'react';

import styles from './WebLink.module.css';

interface WebLinkProps {
	readonly href: string;
	readonly openLink: (href: string) => void;
	readonly children: ReactNode;
}

/**
 * A link to a web address, which the application opens. It carries the address so that the pointer
 * and the system's menu for links show where it leads.
 */
export function WebLink({ children, href, openLink }: WebLinkProps): ReactNode {
	const follow = (event: MouseEvent): void => {
		event.preventDefault();
		openLink(href);
	};
	return (
		<a
			className={styles['link']}
			draggable={false}
			href={href}
			onAuxClick={(event) => {
				if (event.button === 1) follow(event);
			}}
			onClick={follow}
			// Chromium starts scrolling on a middle press before the click that follows the link.
			onMouseDown={(event) => {
				if (event.button === 1) event.preventDefault();
			}}
		>
			{children}
		</a>
	);
}
