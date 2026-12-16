import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { CodeEditorCodeLines } from '../../../code-editor';
import {
	MarkdownElementPortsContext,
	requiredMarkdownElementPorts,
} from '../../markdown-element-ports';
import { MarkdownMessageFoldingContext } from '../../markdown-message-folding';
import type { MarkdownElementProperties } from '../../markdownElementProperties';
import { MarkdownCopyButton } from '../markdown-copy-button/MarkdownCopyButton';
import styles from './MarkdownMessageCodeBlock.module.css';

interface MarkdownMessageCodeBlockProps {
	/** Its place among the message's code blocks, under which the view keeps it opened. */
	readonly block: string;
	readonly code: string;
	/** The language the message names, empty or null for none. */
	readonly language: string | null;
	readonly properties: MarkdownElementProperties;
}

/**
 * A code block of an Agent's message: its language and a copy button above it, which stay in sight
 * while the block scrolls by, colored as the editor colors the language, and folded to its first
 * lines when long. Coloring never changes its height.
 */
export function MarkdownMessageCodeBlock({
	block,
	code,
	language,
	properties,
}: MarkdownMessageCodeBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { highlight } = requiredMarkdownElementPorts(useContext(MarkdownElementPortsContext));
	const folding = useContext(MarkdownMessageFoldingContext);
	const lines = useMemo(() => code.replace(/\n$/u, '').split('\n'), [code]);
	const limit = folding?.codeLines ?? Number.POSITIVE_INFINITY;
	const foldable = lines.length > limit;
	const folded = foldable && folding?.open.has(block) !== true;
	const shownLines = useMemo(
		() => (folded ? lines.slice(0, limit) : lines),
		[folded, limit, lines],
	);
	const shown = useMemo(() => shownLines.join('\n'), [shownLines]);
	const [highlighted, setHighlighted] = useState<{
		readonly code: readonly string[];
		readonly language: string;
		readonly lines: CodeEditorCodeLines;
	} | null>(null);
	useEffect(() => {
		if (language === null || language === '') return undefined;
		let current = true;
		void highlight(shown, language).then(
			(colored) => {
				if (current && colored !== null) {
					setHighlighted({ code: shown.split('\n'), language, lines: colored });
				}
			},
			// A language that does not load leaves its code plain.
			() => undefined,
		);
		return () => {
			current = false;
		};
	}, [highlight, language, shown]);
	const toggle = useMemoizedFn(() => folding?.toggle(block, folded));
	const copied = useMemoizedFn(() => code);
	// Lines read the same as when they were last colored keep their colors while the rest waits for
	// its own, as the lines of a block still being written do.
	const colored = highlighted?.language === language ? highlighted : null;
	let coloredLines = 0;
	while (
		colored !== null &&
		coloredLines < shownLines.length &&
		colored.code[coloredLines] === shownLines[coloredLines]
	) {
		coloredLines += 1;
	}
	return (
		<div className={styles['root']}>
			<div className={styles['header']}>
				<span className={styles['language']}>{language}</span>
				<MarkdownCopyButton saysOutcome text={copied} />
			</div>
			{createElement(
				'pre',
				{ ...properties, className: styles['block'] },
				<code>
					{colored === null || coloredLines === 0
						? shown
						: shownLines.map((line, index) => {
								const runs = index < coloredLines ? colored.lines[index] : undefined;
								return (
									// Lines have no identity of their own, and coloring never reorders them.
									<span key={index}>
										{runs === undefined
											? line
											: runs.map(({ role, text }, run) =>
													role === null ? (
														text
													) : (
														<span key={run} className={styles[role]}>
															{text}
														</span>
													),
												)}
										{index < shownLines.length - 1 ? '\n' : null}
									</span>
								);
							})}
				</code>,
			)}
			{foldable ? (
				<button className={styles['toggle']} type='button' onClick={toggle}>
					{folded
						? intl.formatMessage(markdownPreviewMessages.showAllLines, { count: lines.length })
						: intl.formatMessage(markdownPreviewMessages.showLess)}
				</button>
			) : null}
		</div>
	);
}
