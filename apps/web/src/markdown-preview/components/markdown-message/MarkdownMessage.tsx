import { useMemo, type ReactNode } from 'react';

import { createMessageMarkdownEngine } from '../../createMessageMarkdownEngine';
import {
	MarkdownElementPortsContext,
	type MarkdownElementPorts,
} from '../../markdown-element-ports';
import {
	renderMarkdownChildren,
	type MarkdownBlockRenderer,
	type MarkdownImageRenderer,
} from '../../markdown-elements';
import {
	MarkdownMessageFoldingContext,
	type MarkdownMessageFolding,
} from '../../markdown-message-folding';
import type { MarkdownMessagePorts } from '../../markdown-preview-ports';
import { sanitizeMarkdown } from '../../sanitizeMarkdown';
import { MarkdownLink } from '../markdown-link/MarkdownLink';
import { MarkdownMessageCodeBlock } from '../markdown-message-code-block/MarkdownMessageCodeBlock';
import { MarkdownMessageTable } from '../markdown-message-table/MarkdownMessageTable';
import styles from './MarkdownMessage.module.css';

interface MarkdownMessageProps {
	/** What of the message's long code blocks and tables shows. */
	readonly folding: MarkdownMessageFolding;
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

/** The message's elements, with each code block and table named by its place among its kind. */
function messageElements(text: string): ReactNode {
	let codeBlocks = 0;
	let tables = 0;
	const renderBlock: MarkdownBlockRenderer = (block, key) => {
		if (block.kind === 'code') {
			codeBlocks += 1;
			return (
				<MarkdownMessageCodeBlock
					key={key}
					block={`c${codeBlocks}`}
					code={block.code}
					language={block.language}
					properties={block.properties}
				/>
			);
		}
		tables += 1;
		return (
			<MarkdownMessageTable
				key={key}
				block={`t${tables}`}
				element={block.element}
				renderImage={renderImage}
			/>
		);
	};
	return renderMarkdownChildren(
		sanitizeMarkdown(renderMessage(text)),
		false,
		renderImage,
		renderBlock,
	);
}

/**
 * One message an Agent wrote, in Markdown as the preview sets it, with headings no larger than the
 * conversation's: links ask the application to open them, code blocks color as the editor does and
 * fold with long tables to their first lines and rows, and nothing the message names loads by itself.
 */
export function MarkdownMessage({ folding, ports, text }: MarkdownMessageProps): ReactNode {
	const elementPorts = useMemo(
		(): MarkdownElementPorts => ({
			highlight: ports.highlight,
			openLink: ports.openLink,
			// A message has no headings to link to that its view could scroll to.
			scrollToFragment: () => undefined,
		}),
		[ports.highlight, ports.openLink],
	);
	const elements = useMemo(() => messageElements(text), [text]);
	return (
		<MarkdownElementPortsContext value={elementPorts}>
			<MarkdownMessageFoldingContext value={folding}>
				<div className={styles['root']} dir='auto'>
					{elements}
				</div>
			</MarkdownMessageFoldingContext>
		</MarkdownElementPortsContext>
	);
}
