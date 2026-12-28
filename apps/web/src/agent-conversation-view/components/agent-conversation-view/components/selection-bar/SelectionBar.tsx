import { agentConversationMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
	type RefObject,
} from 'react';

import { selectedWords } from '../../utils/selectedWords';
import { placeByRange, selectedRange } from '../../utils/selection-place';
import styles from './SelectionBar.module.css';

interface SelectionBarProps {
	/** Puts a text into the next message; null where there is no input box that takes one. */
	readonly add: ((text: string) => void) | null;
	/** What holds the selection: a view's root, or the window of a turn's changes. */
	readonly frame: RefObject<HTMLElement | null>;
	/** The folder the Agent works in, from which a changed file is named; null where it is not known. */
	readonly workspace: string | null;
	readonly onEnd: () => void;
}

/** How long the bar says how its copy went before it goes, in ms. */
const COPIED_MILLISECONDS = 800;

/**
 * Has the bar stand by what is selected in the frame for as long as it shows, or until nothing is, as
 * once the list no longer draws the row it was in: `gone` ends the bar then.
 */
function standBy(bar: HTMLElement, frame: HTMLElement, gone: () => void): () => void {
	const listening = new AbortController();
	const { signal } = listening;
	const stand = (): void => {
		const range = selectedRange(frame);
		if (range === null) {
			gone();
			return;
		}
		const place = placeByRange(range, frame, bar);
		bar.toggleAttribute('data-away', place === null);
		if (place === null) return;
		bar.style.left = `${String(place.left)}px`;
		bar.style.top = `${String(place.top)}px`;
	};
	bar.showPopover();
	stand();
	document.addEventListener('selectionchange', stand, { signal });
	window.addEventListener('scroll', stand, { capture: true, passive: true, signal });
	window.addEventListener('resize', stand, { signal });
	// What the selection stands in takes it along as it grows or folds, as the list does above its row.
	const observer = new ResizeObserver(stand);
	observer.observe(frame);
	let around = selectedRange(frame)?.commonAncestorContainer ?? null;
	while (around !== null && around !== frame) {
		if (around instanceof Element) observer.observe(around);
		around = around.parentNode;
	}
	return () => {
		listening.abort();
		observer.disconnect();
		bar.hidePopover();
	};
}

/**
 * The small bar above the first line the person selected in a conversation: what puts the text into
 * the next message, as a quote, and what copies it, which says so for a moment before the bar goes.
 * It stands over everything in the window and moves with the selection, out of sight while that is.
 */
export function SelectionBar({ add, frame, workspace, onEnd }: SelectionBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const bar = useRef<HTMLDivElement>(null);
	const [copied, setCopied] = useState<boolean | null>(null);
	useLayoutEffect(() => {
		if (bar.current === null || frame.current === null) return undefined;
		return standBy(bar.current, frame.current, onEnd);
	}, [frame, onEnd]);
	useEffect(() => {
		if (copied === null) return undefined;
		const timer = setTimeout(onEnd, COPIED_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [copied, onEnd]);
	const quote = (): void => {
		const range = frame.current === null ? null : selectedRange(frame.current);
		const words = range === null ? '' : selectedWords(range, workspace);
		onEnd();
		add?.(words);
	};
	const copyWords = intl.formatMessage(messages.selectionCopy);
	const copiedWords = intl.formatMessage(messages.copied);
	let outcome = '';
	if (copied !== null) outcome = copied ? copiedWords : intl.formatMessage(messages.copyFailed);
	return (
		<div
			ref={bar}
			aria-label={intl.formatMessage(messages.selectionLabel)}
			className={styles['root']}
			data-slot='selection-bar'
			popover='manual'
			role='toolbar'
			// A press leaves the keys and the selection where they are.
			onMouseDown={(event) => event.preventDefault()}
		>
			{add === null ? null : (
				<button className={styles['action']} tabIndex={-1} type='button' onClick={quote}>
					<ProductIcon name='quote' size='menu-leading' />
					{intl.formatMessage(messages.selectionAdd)}
				</button>
			)}
			<button
				// Its name stays as its words change, so that a screen reader says once how the copy went.
				aria-label={copyWords}
				className={styles['action']}
				tabIndex={-1}
				type='button'
				onClick={() => setCopied(document.execCommand('copy'))}
			>
				<ProductIcon name={copied === true ? 'check' : 'copy'} size='menu-leading' />
				<span className={styles['words']}>
					<span>{outcome === '' ? copyWords : outcome}</span>
					<span className={styles['room']}>{outcome === '' ? copiedWords : copyWords}</span>
				</span>
			</button>
			<span className={styles['status']} role='status'>
				{outcome}
			</span>
		</div>
	);
}
