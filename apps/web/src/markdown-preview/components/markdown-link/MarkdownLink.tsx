import {
	createElement,
	useContext,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
} from 'react';

import {
	MarkdownElementPortsContext,
	requiredMarkdownElementPorts,
} from '../../markdown-element-ports';
import type { MarkdownElementProperties } from '../../markdownElementProperties';
import { markdownLinkTarget } from '../../markdown-links';
import styles from './MarkdownLink.module.css';

interface MarkdownLinkProps {
	readonly children: ReactNode;
	/** What the link names; null for an element that is only a place to link to. */
	readonly href: string | null;
	readonly properties: MarkdownElementProperties;
}

/**
 * A link of the document or message. It carries no address for the page to follow, whatever it
 * names: choosing it scrolls to its place in the document, or asks the application to open it.
 */
export function MarkdownLink({ children, href, properties }: MarkdownLinkProps): ReactNode {
	const ports = requiredMarkdownElementPorts(useContext(MarkdownElementPortsContext));
	if (href === null) return createElement('a', properties, children);
	const follow = (event: KeyboardEvent | MouseEvent): void => {
		event.preventDefault();
		const target = markdownLinkTarget(href);
		if (target.kind === 'place') ports.scrollToFragment(target.fragment);
		else ports.openLink(href);
	};
	return createElement(
		'a',
		{
			...properties,
			className: styles['link'],
			onAuxClick: (event: MouseEvent) => {
				if (event.button === 1) follow(event);
			},
			onClick: follow,
			onKeyDown: (event: KeyboardEvent) => {
				if (event.key === 'Enter') follow(event);
			},
			// Chromium starts scrolling on a middle press before the click that follows the link.
			onMouseDown: (event: MouseEvent) => {
				if (event.button === 1) event.preventDefault();
			},
			role: 'link',
			tabIndex: 0,
		},
		children,
	);
}
