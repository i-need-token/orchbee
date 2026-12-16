import { useMemo, useState, type ReactNode } from 'react';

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
import { WrittenMarkdown, type RenderedMarkdown } from '../../WrittenMarkdown';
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
	/** Whether the Agent is still writing it, so that what shows of it grows at its end. */
	readonly writing: boolean;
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
 * A message's elements, or a part's, with each code block and table named by its place among its
 * kind in the whole message: after `codeBlocksBefore` and `tablesBefore` of the parts before it.
 */
function messageElements(
	text: string,
	codeBlocksBefore: number,
	tablesBefore: number,
): RenderedMarkdown {
	let codeBlocks = 0;
	let tables = 0;
	const renderBlock: MarkdownBlockRenderer = (block, key) => {
		if (block.kind === 'code') {
			codeBlocks += 1;
			return (
				<MarkdownMessageCodeBlock
					key={key}
					block={`c${codeBlocksBefore + codeBlocks}`}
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
				block={`t${tablesBefore + tables}`}
				element={block.element}
				renderImage={renderImage}
			/>
		);
	};
	const elements = renderMarkdownChildren(
		sanitizeMarkdown(renderMessage(text)),
		false,
		renderImage,
		renderBlock,
	);
	return { codeBlocks, elements, tables };
}

/**
 * One message an Agent wrote, in Markdown as the preview sets it, with headings no larger than the
 * conversation's: links ask the application to open them, code blocks color as the editor does and
 * fold with long tables to their first lines and rows, and nothing the message names loads by itself.
 *
 * A message that shows while it is written renders block by block as it grows, and keeps those
 * blocks once it is written.
 */
export function MarkdownMessage({
	folding,
	ports,
	text,
	writing,
}: MarkdownMessageProps): ReactNode {
	const elementPorts = useMemo(
		(): MarkdownElementPorts => ({
			highlight: ports.highlight,
			linksShowTarget: true,
			openLink: ports.openLink,
			// A message has no headings to link to that its view could scroll to.
			scrollToFragment: () => undefined,
		}),
		[ports.highlight, ports.openLink],
	);
	// Whether the message showed while it was written stays as it first rendered.
	const [written] = useState(() => (writing ? new WrittenMarkdown(messageElements) : null));
	const whole = useMemo(
		() => (written === null ? messageElements(text, 0, 0).elements : null),
		[text, written],
	);
	const elements = whole ?? written?.elements(text, writing);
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
