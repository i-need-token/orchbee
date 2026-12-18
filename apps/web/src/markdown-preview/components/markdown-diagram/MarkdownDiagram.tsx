import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { createElement, type ReactNode } from 'react';

import type { MarkdownElementProperties } from '../../markdownElementProperties';
import { DiagramToolbar } from './components/diagram-toolbar/DiagramToolbar';
import styles from './MarkdownDiagram.module.css';
import { useMermaidDrawing } from './hooks/useMermaidDrawing';

interface MarkdownDiagramProps {
	/** The code block, as it shows until the diagram is drawn, and when it cannot be. */
	readonly children: ReactNode;
	/** Whether the block's closing fence is written; until it is, the block shows as code. */
	readonly closed: boolean;
	readonly properties: MarkdownElementProperties;
	/** The block's Mermaid code. */
	readonly source: string;
}

/**
 * A Mermaid code block, drawn as its diagram in a frame across the text, with buttons in its corner
 * that show it large, copy its code, and copy or save its picture. Its code shows while it is
 * written and drawn, and with a quiet note under it when it does not draw.
 */
export function MarkdownDiagram({
	children,
	closed,
	properties,
	source,
}: MarkdownDiagramProps): ReactNode {
	const intl = useOrchbeeIntl();
	const drawing = useMermaidDrawing(closed ? source : null);
	if (drawing === null) return children;
	if (drawing.kind === 'failed') {
		return (
			<>
				{children}
				<p className={styles['failed']}>
					{intl.formatMessage(markdownPreviewMessages.diagramFailed)}
				</p>
			</>
		);
	}
	const { image } = drawing;
	const label = intl.formatMessage(markdownPreviewMessages.diagramLabel);
	return createElement(
		'div',
		{ ...properties, className: styles['root'] },
		<img
			alt={label}
			className={styles['image']}
			height={Math.ceil(image.height)}
			src={image.url}
			width={Math.ceil(image.width)}
		/>,
		<div className={styles['toolbar']}>
			<DiagramToolbar image={image} label={label} source={source} />
		</div>,
	);
}
