import { createElement, Fragment, useMemo, type ReactNode, type Ref } from 'react';

import type { RenderMarkdown } from '../../../../createMarkdownEngine';
import { MARKDOWN_ELEMENTS } from '../../../../markdown-markup';
import { markdownImageSource } from '../../../../markdownImageSource';
import { sanitizeMarkdown } from '../../../../sanitizeMarkdown';
import { markdownElementProperties } from '../../utils/markdownElementProperties';
import { MarkdownCodeBlock } from '../markdown-code-block/MarkdownCodeBlock';
import { MarkdownDisabledNotice } from '../markdown-disabled-notice/MarkdownDisabledNotice';
import { MarkdownImage } from '../markdown-image/MarkdownImage';
import { MarkdownLink } from '../markdown-link/MarkdownLink';
import styles from './MarkdownContent.module.css';

interface MarkdownContentProps {
	/** Another one builds every element, and loads what they show, again. */
	readonly generation: number;
	readonly ref: Ref<HTMLDivElement>;
	readonly render: RenderMarkdown;
	/** The document's Markdown. */
	readonly text: string;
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

function renderChildren(parent: DocumentFragment | Element): ReactNode {
	const structural = parent instanceof Element && STRUCTURAL.has(parent.localName);
	return Array.from(parent.childNodes, (node, index) => {
		if (node instanceof Element) return renderElement(node, index);
		if (!(node instanceof Text)) return null;
		return structural && node.data.trim() === '' ? null : node.data;
	});
}

function renderElement(element: Element, key: number): ReactNode {
	const name = element.localName;
	if (!MARKDOWN_ELEMENTS.has(name)) return null;
	const properties = markdownElementProperties(element);
	if (name === 'a') {
		return (
			<MarkdownLink key={key} href={element.getAttribute('href')} properties={properties}>
				{renderChildren(element)}
			</MarkdownLink>
		);
	}
	if (name === 'img') {
		return (
			<MarkdownImage
				key={key}
				alt={element.getAttribute('alt') ?? ''}
				height={element.getAttribute('height')}
				properties={properties}
				source={element.getAttribute('src') ?? ''}
			/>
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
				{renderChildren(code)}
			</MarkdownCodeBlock>
		);
	}
	const children = EMPTY.has(name) ? undefined : renderChildren(element);
	return createElement(name, { ...properties, key }, children);
}

/** Whether what the sanitizer kept of a document has an image that the preview does not load. */
function hasDisabledImage(kept: DocumentFragment): boolean {
	return Array.from(kept.querySelectorAll('img')).some(
		(image) => markdownImageSource(image.getAttribute('src') ?? '').kind === 'insecure',
	);
}

/** The elements a Markdown document shows as, each built from what the sanitizer kept of it. */
export function MarkdownContent({
	generation,
	ref,
	render,
	text,
}: MarkdownContentProps): ReactNode {
	const { children, disabled } = useMemo(() => {
		const kept = sanitizeMarkdown(render(text));
		return { children: renderChildren(kept), disabled: hasDisabledImage(kept) };
	}, [render, text]);
	return (
		<>
			{disabled ? <MarkdownDisabledNotice /> : null}
			<div className={styles['root']} dir='auto' ref={ref}>
				<Fragment key={generation}>{children}</Fragment>
				<div data-line={text.split('\n').length} />
			</div>
		</>
	);
}
