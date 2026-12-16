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

/** The addresses a link may carry where it shows its target: web pages, and mail. */
const SHOWN_ADDRESS = /^(?:https?|mailto):/iu;

/**
 * A link of the document or message. The page never follows it itself, whatever it names: choosing
 * it scrolls to its place in the document, or asks the application to open it. Where the view shows
 * links' targets, a link to a web page carries its address, which the pointer and the system's menu
 * for links show; any other link carries none.
 */
export function MarkdownLink({ children, href, properties }: MarkdownLinkProps): ReactNode {
	const ports = requiredMarkdownElementPorts(useContext(MarkdownElementPortsContext));
	if (href === null) return createElement('a', properties, children);
	const target = markdownLinkTarget(href);
	const address =
		ports.linksShowTarget && target.kind === 'address' && SHOWN_ADDRESS.test(target.address)
			? target.address
			: null;
	const follow = (event: KeyboardEvent | MouseEvent): void => {
		event.preventDefault();
		if (target.kind === 'place') ports.scrollToFragment(target.fragment);
		else ports.openLink(href);
	};
	const shared = {
		...properties,
		className: styles['link'],
		onAuxClick: (event: MouseEvent) => {
			if (event.button === 1) follow(event);
		},
		onClick: follow,
		// Chromium starts scrolling on a middle press before the click that follows the link.
		onMouseDown: (event: MouseEvent) => {
			if (event.button === 1) event.preventDefault();
		},
	};
	// A link with an address is one to the browser, which Enter clicks; one without is made one.
	if (address !== null) {
		return createElement('a', { ...shared, draggable: false, href: address }, children);
	}
	return createElement(
		'a',
		{
			...shared,
			onKeyDown: (event: KeyboardEvent) => {
				if (event.key === 'Enter') follow(event);
			},
			role: 'link',
			tabIndex: 0,
		},
		children,
	);
}
