import { fileExplorerMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';
import { createPortal } from 'react-dom';

import type { ExplorerEdit } from '../../model/ExplorerEdit';
import type { ExplorerNameMessage } from '../../model/explorer-name-validation';
import styles from './ExplorerNameInput.module.css';

interface ExplorerNameInputProps {
	/** The edit the input shows; the row draws a new input for each edit. */
	readonly edit: ExplorerEdit;
}

/** Where the message shows, measured below the input in the window, and the body it goes in. */
interface MessageAnchor {
	readonly blockStart: number;
	readonly body: HTMLElement;
	readonly inlineSize: number;
	readonly inlineStart: number;
}

const MESSAGES: Readonly<Record<ExplorerNameMessage['kind'], MessageDescriptor>> = {
	empty: fileExplorerMessages.nameEmpty,
	exists: fileExplorerMessages.nameExists,
	invalid: fileExplorerMessages.nameInvalid,
	slash: fileExplorerMessages.nameSlash,
	whitespace: fileExplorerMessages.nameWhitespace,
};

/** The name a typed path ends in, whose file icon the input shows. */
function lastName(value: string): string {
	const parts = value.split(/[\\/]/u);
	return parts[parts.length - 1] ?? '';
}

function strong(chunks: readonly React.ReactNode[]): React.ReactNode {
	return <strong>{chunks}</strong>;
}

function sameAnchor(one: MessageAnchor | null, other: MessageAnchor): boolean {
	return (
		one !== null &&
		one.blockStart === other.blockStart &&
		one.body === other.body &&
		one.inlineSize === other.inlineSize &&
		one.inlineStart === other.inlineStart
	);
}

/** An error keeps Enter from applying the name; a warning about whitespace does not. */
function messageTone(message: ExplorerNameMessage | null): 'error' | 'warning' | undefined {
	if (message === null) return undefined;
	return message.kind === 'whitespace' ? 'warning' : 'error';
}

/**
 * VS Code's inline input for a new or renamed item's name in its row: the file icon of the name
 * typed so far, which a folder goes without, as Seti draws none, and VS Code's message below it,
 * an error that keeps Enter from applying the name or a warning that does not. Enter applies, Escape
 * cancels and F2 moves the selection through the name's parts; what the edit does once focus
 * leaves is the edit's.
 */
export function ExplorerNameInput({ edit }: ExplorerNameInputProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const view = React.useSyncExternalStore(edit.subscribe, edit.getSnapshot);
	const inputReference = React.useRef<HTMLInputElement>(null);
	const messageId = React.useId();
	const [anchor, setAnchor] = React.useState<MessageAnchor | null>(null);
	const shown = view !== null;
	React.useLayoutEffect(() => {
		const input = inputReference.current;
		return shown && input !== null ? edit.attach(input) : undefined;
	}, [edit, shown]);
	const message = view?.message ?? null;
	const messageShown = message !== null;
	// The message stays below the input as the tree scrolls and the window or the File Bar resizes.
	React.useLayoutEffect(() => {
		const input = inputReference.current;
		if (!messageShown || input === null) return undefined;
		const document = input.ownerDocument;
		const measure = (): void => {
			const box = input.getBoundingClientRect();
			const next: MessageAnchor = {
				blockStart: box.bottom,
				body: document.body,
				inlineSize: box.width,
				inlineStart: box.left,
			};
			setAnchor((current) => (sameAnchor(current, next) ? current : next));
		};
		measure();
		const resizes = new ResizeObserver(measure);
		resizes.observe(input);
		document.addEventListener('scroll', measure, { capture: true, passive: true });
		document.defaultView?.addEventListener('resize', measure);
		return () => {
			resizes.disconnect();
			document.removeEventListener('scroll', measure, { capture: true });
			document.defaultView?.removeEventListener('resize', measure);
		};
	}, [messageShown]);
	if (view === null) return null;
	const tone = messageTone(message);
	return (
		<span className={styles['root']} data-slot='explorer-name-input'>
			{view.directory ? null : <FileIcon name={lastName(view.value) || ' '} />}
			<Input
				aria-describedby={message === null ? undefined : messageId}
				aria-invalid={tone === 'error' ? true : undefined}
				aria-label={intl.formatMessage(fileExplorerMessages.nameInput)}
				className={styles['input']}
				data-message={tone}
				onChange={(event) => edit.setValue(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
					// Enter and Escape stay with the input, away from the tree and the view around it.
					if (event.key === 'Enter') {
						event.stopPropagation();
						edit.accept();
					} else if (event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						edit.cancel();
					} else if (event.key === 'F2') {
						event.preventDefault();
						edit.cycleSelection(event.currentTarget);
					}
				}}
				ref={inputReference}
				spellCheck={false}
				value={view.value}
			/>
			{message === null || anchor === null
				? null
				: createPortal(
						<div
							className={styles['message']}
							data-kind={tone}
							id={messageId}
							style={{
								'--ob-comp-explorer-name-message-block-start': `${anchor.blockStart}px`,
								'--ob-comp-explorer-name-message-inline-size': `${anchor.inlineSize}px`,
								'--ob-comp-explorer-name-message-inline-start': `${anchor.inlineStart}px`,
							}}
						>
							{intl.formatMessage(MESSAGES[message.kind], {
								b: strong,
								name: 'name' in message ? message.name : '',
							})}
						</div>,
						anchor.body,
					)}
		</span>
	);
}
