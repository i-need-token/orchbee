import { createElement, type ReactNode } from 'react';

import { MarkdownCodeBlock } from './components/markdown-code-block/MarkdownCodeBlock';
import { MarkdownDiagram } from './components/markdown-diagram/MarkdownDiagram';
import { MarkdownLink } from './components/markdown-link/MarkdownLink';
import { MARKDOWN_ELEMENTS } from './markdown-markup';
import {
	markdownElementProperties,
	type MarkdownElementProperties,
} from './markdownElementProperties';

/** An image of rendered Markdown, as its element names it. */
interface MarkdownImageElement {
	readonly alt: string;
	/** As the document writes it: a length in pixels or a percentage; null for the image's own. */
	readonly height: string | null;
	readonly properties: MarkdownElementProperties;
	/** What the document names as the image. */
	readonly source: string;
}

/** What an image shows as, which each view of Markdown decides for itself. */
export type MarkdownImageRenderer = (image: MarkdownImageElement, key: number) => ReactNode;

/** A code block or a table, which a view can show its own way, as a message folds a long one. */
type MarkdownBlock =
	| {
			readonly kind: 'code';
			readonly code: string;
			readonly language: string | null;
			readonly properties: MarkdownElementProperties;
	  }
	| {
			readonly kind: 'table';
			readonly element: Element;
			readonly properties: MarkdownElementProperties;
	  };

/** Shows a code block or table its own way; undefined leaves it as the document shows it. */
export type MarkdownBlockRenderer = (block: MarkdownBlock, key: number) => ReactNode | undefined;

/** A run of text outside links and code blocks, or an inline code span's text, with how it shows. */
interface MarkdownText {
	readonly kind: 'code' | 'text';
	readonly text: string;
	/** How it shows unless the view shows it its own way. */
	readonly shown: ReactNode;
}

/** Shows text its own way, as a message makes a file it names a link to the file. */
export type MarkdownTextRenderer = (text: MarkdownText, key: number) => ReactNode;

/**
 * How a view shows what it shows its own way of rendered Markdown: images always, and code blocks,
 * tables and text where it does.
 */
export interface MarkdownRenderers {
	readonly image: MarkdownImageRenderer;
	readonly block?: MarkdownBlockRenderer | undefined;
	readonly text?: MarkdownTextRenderer | undefined;
}

/** The elements that hold no content. */
const EMPTY: ReadonlySet<string> = new Set(['br', 'col', 'hr', 'img', 'wbr']);
/** The elements that hold other elements alone, where the text between those is only layout. */
const STRUCTURAL: ReadonlySet<string> = new Set([
	'colgroup',
	'table',
	'tbody',
	'tfoot',
	'thead',
	'tr',
]);

/** The same renderers, which leave text as it is: a link's text and an inline code span's text. */
function withoutText(renderers: MarkdownRenderers): MarkdownRenderers {
	return renderers.text === undefined
		? renderers
		: { block: renderers.block, image: renderers.image };
}

/** One element of what the sanitizer kept, as `renderMarkdownChildren` shows each. */
export function renderMarkdownElement(
	element: Element,
	key: number,
	renderers: MarkdownRenderers,
): ReactNode {
	const name = element.localName;
	if (!MARKDOWN_ELEMENTS.has(name)) return null;
	// A form control does nothing here: a checkbox shows whether it is checked, and nothing else shows.
	if (name === 'input') {
		return element.getAttribute('type') === 'checkbox' ? (
			<input key={key} checked={element.hasAttribute('checked')} disabled type='checkbox' />
		) : null;
	}
	const properties = markdownElementProperties(element);
	const children = (): ReactNode =>
		renderMarkdownChildren(element, STRUCTURAL.has(name), renderers);
	if (name === 'a') {
		return (
			<MarkdownLink key={key} href={element.getAttribute('href')} properties={properties}>
				{renderMarkdownChildren(element, false, withoutText(renderers))}
			</MarkdownLink>
		);
	}
	if (name === 'img') {
		return renderers.image(
			{
				alt: element.getAttribute('alt') ?? '',
				height: element.getAttribute('height'),
				properties,
				source: element.getAttribute('src') ?? '',
			},
			key,
		);
	}
	if (name === 'table' && renderers.block !== undefined) {
		const shown = renderers.block({ element, kind: 'table', properties }, key);
		if (shown !== undefined) return shown;
	}
	const code = name === 'pre' && element.childNodes.length === 1 ? element.firstElementChild : null;
	if (code?.localName === 'code') {
		const block = renderCodeBlock(code, key, properties, renderers);
		// A Mermaid block shows as its diagram, and as its code until that is drawn or where it cannot be.
		if (code.getAttribute('data-language')?.toLowerCase() !== 'mermaid') return block;
		return (
			<MarkdownDiagram
				key={key}
				closed={!code.hasAttribute('data-unclosed')}
				properties={properties}
				source={code.textContent}
			>
				{block}
			</MarkdownDiagram>
		);
	}
	if (
		name === 'code' &&
		renderers.text !== undefined &&
		element.parentElement?.localName !== 'pre'
	) {
		const shown = createElement(
			name,
			{ ...properties, key },
			renderMarkdownChildren(element, false, withoutText(renderers)),
		);
		return renderers.text({ kind: 'code', shown, text: element.textContent }, key);
	}
	return createElement(name, { ...properties, key }, EMPTY.has(name) ? undefined : children());
}

/** A code block, as `renderers` show it where they do, and colored as the document shows it otherwise. */
function renderCodeBlock(
	code: Element,
	key: number,
	properties: MarkdownElementProperties,
	renderers: MarkdownRenderers,
): ReactNode {
	const language = code.getAttribute('data-language');
	if (renderers.block !== undefined) {
		const shown = renderers.block(
			{
				code: code.textContent,
				kind: 'code',
				language,
				properties,
			},
			key,
		);
		if (shown !== undefined) return shown;
	}
	return (
		<MarkdownCodeBlock
			key={key}
			code={code.textContent}
			language={language}
			properties={properties}
		>
			{renderMarkdownChildren(code, false, { image: renderers.image })}
		</MarkdownCodeBlock>
	);
}

/**
 * The elements of what the sanitizer kept of rendered Markdown: links that the view follows, code
 * blocks it colors, and images, code blocks, tables and text as `renderers` show them where they
 * do, and the rest as the HTML has them. Where `structural`, text between the elements is only
 * layout and shows as nothing.
 */
export function renderMarkdownChildren(
	parent: DocumentFragment | Element,
	structural: boolean,
	renderers: MarkdownRenderers,
): ReactNode {
	return Array.from(parent.childNodes, (node, index) => {
		if (node instanceof Element) return renderMarkdownElement(node, index, renderers);
		if (!(node instanceof Text)) return null;
		if (structural && node.data.trim() === '') return null;
		return renderers.text === undefined
			? node.data
			: renderers.text({ kind: 'text', shown: node.data, text: node.data }, index);
	});
}
