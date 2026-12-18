import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { ComposerAttachmentItem, ComposerPasted } from '../../types/composer-parts';
import { lineCount } from '../../utils/composer-text';
import styles from './AttachmentStrip.module.css';
import { useObjectUrl } from './hooks/useObjectUrl';

interface AttachmentStripProps {
	readonly items: readonly ComposerAttachmentItem[];
	/** The long texts pasted for the next message, each a piece of its own. */
	readonly pasted: readonly ComposerPasted[];
	/** The pasted text shown in full under the pieces; null for none. */
	readonly openPasted: number | null;
	readonly onRemove: (key: string) => void;
	readonly onRetry: (key: string) => void;
	/** Shows a pasted text in full, or hides it again. */
	readonly onTogglePasted: (key: number) => void;
	readonly onRemovePasted: (key: number) => void;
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

/**
 * What the next message holds besides what is typed, above the input box: each image as a thumbnail
 * and each other file as a tag, with how much of it is read, why it could not be read and a way to try
 * again; each long text pasted as a piece named by its lines, which shows the text in full under the
 * pieces; and a way to take each out.
 */
export function AttachmentStrip({
	items,
	onRemove,
	onRemovePasted,
	onRetry,
	onTogglePasted,
	openPasted,
	pasted,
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
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										aria-label={intl.formatMessage(messages.attachmentRemove, { name: item.name })}
										size='icon-xs'
										variant='ghost'
										onClick={() => onRemove(item.key)}
									/>
								}
							>
								<ProductIcon name='close' />
							</TooltipTrigger>
							<TooltipContent>{remove}</TooltipContent>
						</Tooltip>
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
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											aria-label={removePasted}
											size='icon-xs'
											variant='ghost'
											onClick={() => onRemovePasted(key)}
										/>
									}
								>
									<ProductIcon name='close' />
								</TooltipTrigger>
								<TooltipContent>{removePasted}</TooltipContent>
							</Tooltip>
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
