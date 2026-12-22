import type { MouseEvent, ReactNode } from 'react';

import styles from './LinkedText.module.css';

interface LinkedTextProps {
	readonly text: string;
	readonly openLink: (href: string) => void;
}

/** A web address in a text, up to the space or the closing mark that ends it. */
const ADDRESS = /https?:\/\/[^\s<>"'`）」』】]+[^\s<>"'`）」』】.,;:!?。，；：！？)\]]/gu;

/**
 * A text with its web addresses as links the application opens, which carry their address so that
 * the pointer and the system's menu for links show where each leads.
 */
export function LinkedText({ openLink, text }: LinkedTextProps): ReactNode {
	const nodes: ReactNode[] = [];
	let end = 0;
	for (const match of text.matchAll(ADDRESS)) {
		const start = match.index;
		const address = match[0];
		if (start > end) nodes.push(text.slice(end, start));
		const follow = (event: MouseEvent): void => {
			event.preventDefault();
			openLink(address);
		};
		nodes.push(
			<a
				key={start}
				className={styles['link']}
				draggable={false}
				href={address}
				onAuxClick={(event) => {
					if (event.button === 1) follow(event);
				}}
				onClick={follow}
				// Chromium starts scrolling on a middle press before the click that follows the link.
				onMouseDown={(event) => {
					if (event.button === 1) event.preventDefault();
				}}
			>
				{address}
			</a>,
		);
		end = start + address.length;
	}
	if (end < text.length) nodes.push(text.slice(end));
	return nodes;
}
