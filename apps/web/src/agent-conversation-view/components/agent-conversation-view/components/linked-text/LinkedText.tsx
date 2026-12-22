import type { ReactNode } from 'react';

import { WebLink } from '../web-link/WebLink';

interface LinkedTextProps {
	readonly text: string;
	readonly openLink: (href: string) => void;
}

/** A web address in a text, up to the space or the closing mark that ends it. */
const ADDRESS = /https?:\/\/[^\s<>"'`）」』】]+[^\s<>"'`）」』】.,;:!?。，；：！？)\]]/gu;

/** A text with its web addresses as links the application opens. */
export function LinkedText({ openLink, text }: LinkedTextProps): ReactNode {
	const nodes: ReactNode[] = [];
	let end = 0;
	for (const match of text.matchAll(ADDRESS)) {
		const start = match.index;
		const address = match[0];
		if (start > end) nodes.push(text.slice(end, start));
		nodes.push(
			<WebLink key={start} href={address} openLink={openLink}>
				{address}
			</WebLink>,
		);
		end = start + address.length;
	}
	if (end < text.length) nodes.push(text.slice(end));
	return nodes;
}
