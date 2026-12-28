import { Fragment, useMemo, useState, type ReactNode } from 'react';

import { createMessageMarkdownEngine } from '../../createMessageMarkdownEngine';
import {
	MarkdownElementPortsContext,
	type MarkdownElementPorts,
} from '../../markdown-element-ports';
import {
	renderMarkdownChildren,
	type MarkdownBlockRenderer,
	type MarkdownImageRenderer,
	type MarkdownRenderers,
	type MarkdownTextRenderer,
} from '../../markdown-elements';
import {
	codeFile,
	MarkdownMessageFilesContext,
	messageFileNames,
	textPieces,
	type MarkdownMessageFiles,
} from '../../markdown-message-files';
import {
	MarkdownMessageFoldingContext,
	type MarkdownMessageFolding,
} from '../../markdown-message-folding';
import type { MarkdownMessagePorts } from '../../markdown-preview-ports';
import { sanitizeMarkdown } from '../../sanitizeMarkdown';
import { WrittenMarkdown, type RenderedMarkdown } from '../../WrittenMarkdown';
import { MarkdownFileName } from '../markdown-file-name/MarkdownFileName';
import { MarkdownLink } from '../markdown-link/MarkdownLink';
import { MarkdownMessageCodeBlock } from '../markdown-message-code-block/MarkdownMessageCodeBlock';
import { MarkdownMessageTable } from '../markdown-message-table/MarkdownMessageTable';
import { useFoundFiles } from './hooks/useFoundFiles';
import styles from './MarkdownMessage.module.css';

interface MarkdownMessageProps {
	/** What of the message's long code blocks and tables shows. */
	readonly folding: MarkdownMessageFolding;
	readonly ports: MarkdownMessagePorts;
	/** The message's Markdown. */
	readonly text: string;
	/** Whether the Agent is still writing it, so that what shows of it grows at its end. */
	readonly writing: boolean;
	/** Whether it stands in a card, such as the input box's, rather than on the conversation's sheet. */
	readonly inCard?: boolean;
	/**
	 * Whether the message is a remark among a turn's steps, which reads a size smaller and muted, as
	 * the rest of the process does, under the answer's weight.
	 */
	readonly quiet?: boolean;
	/**
	 * Whether the message ranks under the answers but stays as easy to read, as the answer to a
	 * question asked on the side, which reads a size smaller in the answer's color.
	 */
	readonly small?: boolean;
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
 * A message's text, with each name of a file it may write as one that becomes a link once the
 * application finds the file: an inline code span's text whole, and in other text each run that
 * reads as a file's name or a path.
 */
const renderText: MarkdownTextRenderer = ({ kind, shown, text }, key) => {
	if (kind === 'code') {
		const file = codeFile(text);
		return file === null ? (
			shown
		) : (
			<MarkdownFileName key={key} file={file}>
				{shown}
			</MarkdownFileName>
		);
	}
	const pieces = textPieces(text);
	if (!pieces.some((piece) => piece.file !== null)) return shown;
	return (
		<Fragment key={key}>
			{pieces.map((piece, index) =>
				piece.file === null ? (
					piece.text
				) : (
					// A text's pieces keep their order and never change for the same text.
					<MarkdownFileName key={index} file={piece.file}>
						{piece.text}
					</MarkdownFileName>
				),
			)}
		</Fragment>
	);
};

/** How a table's cells show, as the rest of the message's text does. */
const TABLE_RENDERERS: MarkdownRenderers = { image: renderImage, text: renderText };

const NO_NAMES: readonly string[] = [];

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
				renderers={TABLE_RENDERERS}
			/>
		);
	};
	const elements = renderMarkdownChildren(sanitizeMarkdown(renderMessage(text)), false, {
		block: renderBlock,
		image: renderImage,
		text: renderText,
	});
	return { codeBlocks, elements, tables };
}

/**
 * One message an Agent wrote, in Markdown as the preview sets it, with headings no larger than the
 * conversation's: the application takes a chosen link, code blocks color as the editor does and fold
 * with long tables to their first lines and rows, and nothing the message names loads by itself. Once
 * it is written, the names of files it writes that the application finds become links to the files.
 *
 * A message that shows while it is written renders block by block as it grows, and keeps those
 * blocks once it is written.
 */
export function MarkdownMessage({
	folding,
	inCard = false,
	ports,
	quiet = false,
	small = false,
	text,
	writing,
}: MarkdownMessageProps): ReactNode {
	const elementPorts = useMemo(
		(): MarkdownElementPorts => ({
			followLink: ports.followLink,
			highlight: ports.highlight,
			linksShowTarget: true,
			// A message has no headings to link to that its view could scroll to.
			scrollToFragment: () => undefined,
		}),
		[ports.followLink, ports.highlight],
	);
	// Whether the message showed while it was written stays as it first rendered.
	const [written] = useState(() => (writing ? new WrittenMarkdown(messageElements) : null));
	const whole = useMemo(
		() => (written === null ? messageElements(text, 0, 0).elements : null),
		[text, written],
	);
	const elements = whole ?? written?.elements(text, writing);
	// A message still being written names files it has not finished writing the names of.
	const names = useMemo(
		() => (writing ? NO_NAMES : messageFileNames(sanitizeMarkdown(renderMessage(text)))),
		[text, writing],
	);
	const found = useFoundFiles(names, ports);
	const files = useMemo((): MarkdownMessageFiles => ({ found }), [found]);
	return (
		<MarkdownElementPortsContext value={elementPorts}>
			<MarkdownMessageFoldingContext value={folding}>
				<MarkdownMessageFilesContext value={files}>
					<div
						className={styles['root']}
						data-in-card={inCard ? '' : undefined}
						data-quiet={quiet ? '' : undefined}
						data-small={small ? '' : undefined}
						dir='auto'
					>
						{elements}
					</div>
				</MarkdownMessageFilesContext>
			</MarkdownMessageFoldingContext>
		</MarkdownElementPortsContext>
	);
}
