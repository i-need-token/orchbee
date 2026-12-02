import { createElement, Fragment, type ReactNode, type Ref } from 'react';

import { MARKDOWN_ELEMENTS } from '../../../../markdown-markup';
import { sanitizeMarkdown } from '../../../../sanitizeMarkdown';
import type { MarkdownShown, MarkdownShownRun } from '../../hooks/useMarkdownDocument';
import { markdownElementProperties } from '../../utils/markdownElementProperties';
import { MarkdownCodeBlock } from '../markdown-code-block/MarkdownCodeBlock';
import { MarkdownDisabledNotice } from '../markdown-disabled-notice/MarkdownDisabledNotice';
import { MarkdownImage } from '../markdown-image/MarkdownImage';
import { MarkdownLink } from '../markdown-link/MarkdownLink';
import styles from './MarkdownContent.module.css';

interface MarkdownContentProps {
	readonly ref: Ref<HTMLDivElement>;
	readonly shown: MarkdownShown;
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

/**
 * What each run's nodes show as, by its nodes: a run that keeps its nodes as the text changes keeps
 * the same elements, which React leaves as they are.
 */
const runElements = new WeakMap<DocumentFragment, ReactNode>();

function renderChildren(parent: DocumentFragment | Element, structural: boolean): ReactNode {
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
	const children = (): ReactNode => renderChildren(element, STRUCTURAL.has(name));
	if (name === 'a') {
		return (
			<MarkdownLink key={key} href={element.getAttribute('href')} properties={properties}>
				{children()}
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
				{renderChildren(code, false)}
			</MarkdownCodeBlock>
		);
	}
	return createElement(name, { ...properties, key }, EMPTY.has(name) ? undefined : children());
}

/** What a run shows as, built from what the sanitizer keeps of its nodes. */
function renderRun({ nodes, structural }: MarkdownShownRun): ReactNode {
	let elements = runElements.get(nodes);
	if (elements === undefined) {
		elements = renderChildren(sanitizeMarkdown(nodes), structural);
		runElements.set(nodes, elements);
	}
	return elements;
}

/**
 * The runs from `start` to `end`, which share their containers above `depth`: each run in none at
 * `depth` by itself, and next to each other those in the same container at `depth`, in its element.
 */
function renderRuns(
	runs: readonly MarkdownShownRun[],
	start: number,
	end: number,
	depth: number,
): ReactNode[] {
	const children: ReactNode[] = [];
	/** How many elements of each container show so far, which only stands in for one another. */
	const counts = new Map<string, number>();
	let index = start;
	while (index < end) {
		const run = runs[index];
		if (run === undefined) break;
		const container = run.containers[depth];
		if (container === undefined) {
			children.push(<Fragment key={`${run.generation}:${index}`}>{renderRun(run)}</Fragment>);
			index += 1;
			continue;
		}
		const name = `${run.generation}:${container.serial}:${container.name}`;
		let last = index + 1;
		for (let next = runs[last]; last < end && next !== undefined; next = runs[last]) {
			const other = next.containers[depth];
			const same = `${next.generation}:${other?.serial}:${other?.name}` === name;
			if (!same) break;
			last += 1;
		}
		const count = counts.get(name) ?? 0;
		counts.set(name, count + 1);
		children.push(
			createElement(
				container.name,
				{ ...container.properties, key: `${name}:${count}` },
				renderRuns(runs, index, last, depth + 1),
			),
		);
		index = last;
	}
	return children;
}

/**
 * The elements of the runs of a Markdown document that show, each built from what the sanitizer kept
 * of it, and after them an element at the source line that they reach to.
 */
export function MarkdownContent({ ref, shown }: MarkdownContentProps): ReactNode {
	const { disabled, endLine, runs } = shown;
	return (
		<>
			{disabled ? <MarkdownDisabledNotice /> : null}
			<div className={styles['root']} dir='auto' ref={ref}>
				{renderRuns(runs, 0, runs.length, 0)}
				<div data-line={endLine} />
			</div>
		</>
	);
}
