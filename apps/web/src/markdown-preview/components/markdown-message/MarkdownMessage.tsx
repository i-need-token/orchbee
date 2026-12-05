import { useMemo, type ReactNode } from 'react';

import { createMessageMarkdownEngine } from '../../createMessageMarkdownEngine';
import {
	MarkdownElementPortsContext,
	type MarkdownElementPorts,
} from '../../markdown-element-ports';
import { renderMarkdownChildren, type MarkdownImageRenderer } from '../../markdown-elements';
import type { MarkdownMessagePorts } from '../../markdown-preview-ports';
import { sanitizeMarkdown } from '../../sanitizeMarkdown';
import { MarkdownLink } from '../markdown-link/MarkdownLink';
import styles from './MarkdownMessage.module.css';

interface MarkdownMessageProps {
	readonly ports: MarkdownMessagePorts;
	/** The message's Markdown. */
	readonly text: string;
}

const renderMessage = createMessageMarkdownEngine();

const NO_PROPERTIES = {};

/** A message's image loads nothing: it shows as a link to what it names. */
const renderImage: MarkdownImageRenderer = ({ alt, source }, key) => (
	<MarkdownLink key={key} href={source} properties={NO_PROPERTIES}>
		{alt === '' ? source : alt}
	</MarkdownLink>
);

/**
 * One message an Agent wrote, in Markdown as the preview sets it: links ask the application to open
 * them, code blocks color as the editor does, and nothing the message names loads by itself.
 */
export function MarkdownMessage({ ports, text }: MarkdownMessageProps): ReactNode {
	const elementPorts = useMemo(
		(): MarkdownElementPorts => ({
			highlight: ports.highlight,
			openLink: ports.openLink,
			// A message has no headings to link to that its view could scroll to.
			scrollToFragment: () => undefined,
		}),
		[ports.highlight, ports.openLink],
	);
	const elements = useMemo(
		() => renderMarkdownChildren(sanitizeMarkdown(renderMessage(text)), false, renderImage),
		[text],
	);
	return (
		<MarkdownElementPortsContext value={elementPorts}>
			<div className={styles['root']} dir='auto'>
				{elements}
			</div>
		</MarkdownElementPortsContext>
	);
}
