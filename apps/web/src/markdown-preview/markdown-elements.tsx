import { createElement, type ReactNode } from 'react';

import { MarkdownCodeBlock } from './components/markdown-code-block/MarkdownCodeBlock';
import { MarkdownLink } from './components/markdown-link/MarkdownLink';
import { MARKDOWN_ELEMENTS } from './markdown-markup';
import {
	markdownElementProperties,
	type MarkdownElementProperties,
} from './markdownElementProperties';

/** An image of rendered Markdown, as its element names it. */
export interface MarkdownImageElement {
	readonly alt: string;
	/** As the document writes it: a length in pixels or a percentage; null for the image's own. */
	readonly height: string | null;
	readonly properties: MarkdownElementProperties;
	/** What the document names as the image. */
	readonly source: string;
}

/** What an image shows as, which each view of Markdown decides for itself. */
export type MarkdownImageRenderer = (image: MarkdownImageElement, key: number) => ReactNode;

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

function renderElement(
	element: Element,
	key: number,
	renderImage: MarkdownImageRenderer,
): ReactNode {
	const name = element.localName;
	if (!MARKDOWN_ELEMENTS.has(name)) return null;
	const properties = markdownElementProperties(element);
	const children = (): ReactNode =>
		renderMarkdownChildren(element, STRUCTURAL.has(name), renderImage);
	if (name === 'a') {
		return (
			<MarkdownLink key={key} href={element.getAttribute('href')} properties={properties}>
				{children()}
			</MarkdownLink>
		);
	}
	if (name === 'img') {
		return renderImage(
			{
				alt: element.getAttribute('alt') ?? '',
				height: element.getAttribute('height'),
				properties,
				source: element.getAttribute('src') ?? '',
			},
			key,
		);
	}
	const code = name === 'pre' && element.childNodes.length === 1 ? element.firstElementChild : null;
	if (code?.localName === 'code') {
		return (
			<MarkdownCodeBlock
				key={key}
				code={code.textContent}
				language={code.getAttribute('data-language')}
				properties={properties}
			>
				{renderMarkdownChildren(code, false, renderImage)}
			</MarkdownCodeBlock>
		);
	}
	return createElement(name, { ...properties, key }, EMPTY.has(name) ? undefined : children());
}

/**
 * The elements of what the sanitizer kept of rendered Markdown: links that the view follows, code
 * blocks it colors, images as `renderImage` shows them, and the rest as the HTML has them. Where
 * `structural`, text between the elements is only layout and shows as nothing.
 */
export function renderMarkdownChildren(
	parent: DocumentFragment | Element,
	structural: boolean,
	renderImage: MarkdownImageRenderer,
): ReactNode {
	return Array.from(parent.childNodes, (node, index) => {
		if (node instanceof Element) return renderElement(node, index, renderImage);
		if (!(node instanceof Text)) return null;
		return structural && node.data.trim() === '' ? null : node.data;
	});
}
