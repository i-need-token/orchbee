import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useState, type ReactNode } from 'react';

import type {
	ComposerAttachmentItem,
	ComposerPasted,
	ComposerPicked,
} from '../../types/composer-parts';
import { lineCount } from '../../utils/composer-text';
import styles from './AttachmentStrip.module.css';
import { useObjectUrl } from './hooks/useObjectUrl';

interface AttachmentStripProps {
	readonly items: readonly ComposerAttachmentItem[];
	/** The files picked on the Agent's computer, which the next message names by their paths. */
	readonly picked: readonly ComposerPicked[];
	/** The long texts pasted for the next message, each a piece of its own. */
	readonly pasted: readonly ComposerPasted[];
	/** The pasted text shown in full under the pieces; null for none. */
	readonly openPasted: number | null;
	readonly onRemove: (key: string) => void;
	readonly onRetry: (key: string) => void;
	/** Shows a pasted text in full, or hides it again. */
	readonly onTogglePasted: (key: number) => void;
	readonly onRemovePasted: (key: number) => void;
	readonly onRemovePicked: (key: number) => void;
}

/** The longest text a pasted piece names by its characters; a longer one goes by its lines. */
const NAMED_BY_LINES = 10;

const messages = agentConversationComposerMessages;

/**
 * A small picture of an image the person pasted or dropped, or the file icon until it shows and where
 * the browser cannot draw it.
 */
function Thumbnail({ item }: { readonly item: ComposerAttachmentItem }): ReactNode {
	const url = useObjectUrl(item.kind === 'image' ? item.file : null);
	const [broken, setBroken] = useState<string | null>(null);
	if (url === null || broken === url) return <ProductIcon name='file' size='menu-leading' />;
	return <img alt='' className={styles['thumbnail']} src={url} onError={() => setBroken(url)} />;
}

/** A small picture of an image the person picked, or the file's icon for any other file. */
function PickedThumbnail({ file }: { readonly file: ComposerPicked }): ReactNode {
	const [broken, setBroken] = useState(false);
	if (file.image === null || broken) return <FileIcon name={file.name} path={file.path} />;
	return (
		<img alt='' className={styles['thumbnail']} src={file.image} onError={() => setBroken(true)} />
	);
}

/** The way to take one thing out of the next message, which its tooltip names. */
function RemoveButton({
	label,
	onRemove,
	tooltip,
}: {
	readonly label: string;
	readonly onRemove: () => void;
	readonly tooltip: string;
}): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={<Button aria-label={label} size='icon-xs' variant='ghost' onClick={onRemove} />}
			>
				<ProductIcon name='close' />
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

/**
 * What the next message holds besides what is typed, above the input box: each image as a thumbnail
 * and each other file as a tag, with how much of it is read, why it could not be read and a way to try
 * again; each file picked on the Agent's computer the same way, with its path on hover; each long
 * text pasted as a piece named by its lines, which shows the text in full under the pieces; and a
 * way to take each out.
 */
export function AttachmentStrip({
	items,
	onRemove,
	onRemovePasted,
	onRemovePicked,
	onRetry,
	onTogglePasted,
	openPasted,
	pasted,
	picked,
}: AttachmentStripProps): ReactNode {
	const intl = useOrchbeeIntl();
	const remove = intl.formatMessage(messages.attachmentRemoveShort);
	const removePasted = intl.formatMessage(messages.pastedRemove);
	const shown = pasted.find(({ key }) => key === openPasted);
	return (
		<div className={styles['root']}>
			<ul aria-label={intl.formatMessage(messages.attachmentsLabel)} className={styles['list']}>
				{items.map((item) => (
					<li key={item.key} className={styles['item']} data-state={item.state}>
						<Thumbnail item={item} />
						<span className={styles['name']} dir='auto'>
							{item.name}
						</span>
						{item.state === 'reading' ? (
							<span
								aria-label={intl.formatMessage(messages.attachmentReading, {
									name: item.name,
									share: item.share,
								})}
								className={styles['progress']}
								role='status'
							>
								{intl.formatNumber(item.share, { style: 'percent' })}
							</span>
						) : null}
						{item.state === 'failed' ? (
							<>
								<span className={styles['failed']} role='alert'>
									{item.reason === null
										? intl.formatMessage(messages.attachmentFailed)
										: intl.formatMessage(messages.withReason, {
												reason: item.reason,
												text: intl.formatMessage(messages.attachmentFailed),
											})}
								</span>
								<Button size='xs' variant='ghost' onClick={() => onRetry(item.key)}>
									{intl.formatMessage(messages.tryAgain)}
								</Button>
							</>
						) : null}
						<RemoveButton
							label={intl.formatMessage(messages.attachmentRemove, { name: item.name })}
							tooltip={remove}
							onRemove={() => onRemove(item.key)}
						/>
					</li>
				))}
				{picked.map((file) => (
					<li key={`picked-${String(file.key)}`} className={styles['item']} data-state='ready'>
						<PickedThumbnail file={file} />
						<Tooltip>
							<TooltipTrigger render={<span className={styles['name']} dir='auto' />}>
								{file.name}
							</TooltipTrigger>
							<TooltipContent>{file.path}</TooltipContent>
						</Tooltip>
						<RemoveButton
							label={intl.formatMessage(messages.attachmentRemove, { name: file.name })}
							tooltip={remove}
							onRemove={() => onRemovePicked(file.key)}
						/>
					</li>
				))}
				{pasted.map(({ key, text }) => {
					const lines = lineCount(text);
					const name =
						lines > NAMED_BY_LINES
							? intl.formatMessage(messages.pastedLines, { lines })
							: intl.formatMessage(messages.pastedCharacters, { count: [...text].length });
					return (
						<li key={`pasted-${String(key)}`} className={styles['item']} data-state='ready'>
							<button
								aria-expanded={openPasted === key}
								className={styles['pasted']}
								type='button'
								onClick={() => onTogglePasted(key)}
							>
								<ProductIcon name='clipboard' size='menu-leading' />
								<span className={styles['name']}>{name}</span>
							</button>
							<RemoveButton
								label={removePasted}
								tooltip={removePasted}
								onRemove={() => onRemovePasted(key)}
							/>
						</li>
					);
				})}
			</ul>
			{shown === undefined ? null : (
				<pre
					aria-label={intl.formatMessage(messages.pastedList)}
					className={styles['full']}
					tabIndex={0}
				>
					{shown.text}
				</pre>
			)}
		</div>
	);
}
