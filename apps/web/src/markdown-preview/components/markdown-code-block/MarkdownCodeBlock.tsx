import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { createElement, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { CodeEditorCodeLines } from '../../../code-editor';
import {
	MarkdownElementPortsContext,
	requiredMarkdownElementPorts,
} from '../../markdown-element-ports';
import type { MarkdownElementProperties } from '../../markdownElementProperties';
import styles from './MarkdownCodeBlock.module.css';

interface MarkdownCodeBlockProps {
	/** The code as the document shows it. */
	readonly children: ReactNode;
	/** The code's text. */
	readonly code: string;
	/** The language the document names, empty or null for none. */
	readonly language: string | null;
	readonly properties: MarkdownElementProperties;
}

/** How long the button says the code was copied. */
const COPIED_MILLISECONDS = 2000;

/**
 * A block of code, colored as the editor colors its language once the language has loaded, with VS
 * Code's button that copies it.
 */
export function MarkdownCodeBlock({
	children,
	code,
	language,
	properties,
}: MarkdownCodeBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { highlight } = requiredMarkdownElementPorts(useContext(MarkdownElementPortsContext));
	const codeReference = useRef<HTMLElement>(null);
	const [highlighted, setHighlighted] = useState<{
		readonly code: string;
		readonly language: string;
		readonly lines: CodeEditorCodeLines;
	} | null>(null);
	useEffect(() => {
		if (language === null || language === '') return undefined;
		let current = true;
		void highlight(code, language).then(
			(lines) => {
				if (current && lines !== null) setHighlighted({ code, language, lines });
			},
			// A language that does not load leaves its code plain.
			() => undefined,
		);
		return () => {
			current = false;
		};
	}, [code, highlight, language]);
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return undefined;
		const timer = setTimeout(() => setCopied(false), COPIED_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = useMemoizedFn(() => {
		void navigator.clipboard.writeText(codeReference.current?.textContent ?? code).then(
			() => setCopied(true),
			// A refused clipboard leaves the button as it was, and the code there to select.
			() => undefined,
		);
	});
	const lines =
		highlighted?.code === code && highlighted.language === language ? highlighted.lines : null;
	return (
		<div className={styles['root']}>
			{createElement(
				'pre',
				{ ...properties, className: styles['block'] },
				<code ref={codeReference}>
					{lines === null
						? children
						: lines.map((line, index) => (
								<span key={index}>
									{line.map(({ role, text }, run) =>
										role === null ? (
											text
										) : (
											<span key={run} className={styles[role]}>
												{text}
											</span>
										),
									)}
									{index < lines.length - 1 ? '\n' : null}
								</span>
							))}
				</code>,
			)}
			<Button
				aria-label={intl.formatMessage(markdownPreviewMessages.copyCodeBlock)}
				className={styles['copy']}
				size='icon-xs'
				variant='ghost'
				onClick={copy}
			>
				<ProductIcon name={copied ? 'check' : 'copy'} />
			</Button>
		</div>
	);
}
