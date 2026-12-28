import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuTrigger,
} from '@orchbee/ui/components';
import {
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
} from 'react';

import { createMarkdownEngine } from '../../createMarkdownEngine';
import {
	MarkdownElementPortsContext,
	type MarkdownElementPorts,
} from '../../markdown-element-ports';
import { lineAt, markdownLines } from '../../markdown-lines';
import type {
	MarkdownPreviewHandle,
	MarkdownPreviewPorts,
	MarkdownPreviewPosition,
	MarkdownPreviewStart,
	MarkdownPreviewText,
} from '../../markdown-preview-ports';
import { MarkdownContent } from './components/markdown-content/MarkdownContent';
import { MarkdownFind } from './components/markdown-find/MarkdownFind';
import { MarkdownPreviewPortsContext } from './contexts/markdown-preview-ports-context';
import { useMarkdownDocument } from './hooks/useMarkdownDocument';
import { useMarkdownFind } from './hooks/useMarkdownFind';
import { useMarkdownPreviewMenu } from './hooks/useMarkdownPreviewMenu';
import { useMarkdownPreviewScrolling } from './hooks/useMarkdownPreviewScrolling';
import { useMarkdownPreviewText } from './hooks/useMarkdownPreviewText';
import styles from './MarkdownPreview.module.css';

interface MarkdownPreviewProps {
	/** The preview's accessible name. */
	readonly label: string;
	/** Receives a handle as the preview shows, and null as it goes. */
	readonly onHandle: (handle: MarkdownPreviewHandle | null) => void;
	/** Told where the preview is once the person has scrolled it. */
	readonly onScroll: (position: MarkdownPreviewPosition) => void;
	readonly platform: KeyboardShortcutPlatform;
	readonly ports: MarkdownPreviewPorts;
	/** Where the preview starts. */
	readonly start: MarkdownPreviewStart;
	/** The document, which the preview keeps for as long as it shows. */
	readonly text: MarkdownPreviewText;
}

/**
 * VS Code's Markdown preview of one document: what its text shows as, rendered as it changes, with
 * links, images, copying, find, scrolling by the lines of the text, and a double click to a line of it.
 */
export function MarkdownPreview({
	label,
	onHandle,
	onScroll,
	platform,
	ports,
	start,
	text,
}: MarkdownPreviewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const scroller = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	/** Whether the preview waits for its document to show the place it was sent to. */
	const waiting = useRef(false);
	const [generation, setGeneration] = useState(0);
	const frontMatterLabel = intl.formatMessage(markdownPreviewMessages.frontMatter);
	const render = useMemo(() => createMarkdownEngine(frontMatterLabel), [frontMatterLabel]);
	const markdown = useMarkdownPreviewText(text);
	const shown = useMarkdownDocument({ content, generation, render, text: markdown, waiting });
	const { complete, shownLine } = shown;
	const { concealed, hold, scrollTo } = useMarkdownPreviewScrolling({
		complete,
		content,
		onScroll,
		scroller,
		shownLine,
		start,
		waiting,
	});
	const find = useMarkdownFind({ complete, content, scroller });
	const { show: showFind } = find;
	const elementPorts = useMemo(
		(): MarkdownElementPorts => ({
			followLink: (href) => ports.openLink(href),
			highlight: ports.highlight,
			linksShowTarget: false,
			scrollToFragment: (fragment) => scrollTo({ fragment, kind: 'fragment' }),
		}),
		[ports, scrollTo],
	);
	useLayoutEffect(() => {
		onHandle({
			find: showFind,
			focus: (options) => scroller.current?.focus({ ...options, preventScroll: true }),
			hasFocus: () => scroller.current?.contains(document.activeElement) === true,
			refresh: () => {
				hold();
				setGeneration((current) => current + 1);
			},
			scrollTo,
		});
		return () => onHandle(null);
	}, [hold, onHandle, scrollTo, showFind]);
	const menu = useMarkdownPreviewMenu(scroller, ports.openImage);
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const { activeElement, body } = document;
		// What an item opened has taken the keys already.
		const placed =
			activeElement !== null &&
			activeElement !== body &&
			activeElement.closest('[role="menu"]') === null;
		return placed ? false : (scroller.current ?? false);
	});
	const onDoubleClick = ({ clientY, target }: MouseEvent): void => {
		const ignored = target instanceof Element && target.closest('a, button') !== null;
		if (ignored || content.current === null) return;
		ports.openSource(Math.floor(lineAt(markdownLines(content.current), clientY)));
	};
	const onKeyDown = (event: KeyboardEvent): void => {
		find.onKeyDown(event);
		const modifier = platform === 'apple' ? event.metaKey : event.ctrlKey;
		if (!modifier || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'a') return;
		event.preventDefault();
		const root = content.current;
		const end = root?.lastElementChild;
		// To the element at the end, before which what shows later comes, and so in the selection too.
		if (root && end) getSelection()?.setBaseAndExtent(root, 0, end, 0);
	};
	return (
		<div className={styles['frame']}>
			<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
				<ContextMenuTrigger
					aria-label={label}
					className={styles['root']}
					data-slot='markdown-preview'
					ref={scroller}
					role='document'
					tabIndex={0}
					onDoubleClick={onDoubleClick}
					onKeyDown={onKeyDown}
				>
					<MarkdownElementPortsContext value={elementPorts}>
						<MarkdownPreviewPortsContext value={ports}>
							<MarkdownContent ref={content} shown={shown} />
						</MarkdownPreviewPortsContext>
					</MarkdownElementPortsContext>
				</ContextMenuTrigger>
				<ContextMenuContent className={styles['menu']} finalFocus={finalFocus}>
					{menu.overImage ? (
						<>
							<ContextMenuItem onClick={menu.copyImage}>
								{intl.formatMessage(markdownPreviewMessages.copyImage)}
							</ContextMenuItem>
							{menu.openImage === null ? null : (
								<ContextMenuItem onClick={menu.openImage}>
									{intl.formatMessage(markdownPreviewMessages.openImage)}
								</ContextMenuItem>
							)}
						</>
					) : (
						<ContextMenuItem disabled={!menu.selected} onClick={menu.copy}>
							{intl.formatMessage(markdownPreviewMessages.copy)}
						</ContextMenuItem>
					)}
				</ContextMenuContent>
			</ContextMenu>
			{/* Over the content, which hiding would have the browser style every element again. */}
			{concealed ? <div aria-hidden className={styles['cover']} /> : null}
			{find.open ? <MarkdownFind find={find} /> : null}
		</div>
	);
}
