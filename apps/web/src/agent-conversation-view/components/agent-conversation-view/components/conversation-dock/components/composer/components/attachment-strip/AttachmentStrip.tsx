import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { ComposerAttachmentItem } from '../../types/composer-parts';
import styles from './AttachmentStrip.module.css';
import { useObjectUrl } from './hooks/useObjectUrl';

interface AttachmentStripProps {
	readonly items: readonly ComposerAttachmentItem[];
	readonly onRemove: (key: string) => void;
	readonly onRetry: (key: string) => void;
}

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
 * The files for the next message, above the input box: each image as a thumbnail and each other file
 * as a tag, with how much of it is read, why it could not be read and a way to try again, and a way
 * to take it out.
 */
export function AttachmentStrip({ items, onRemove, onRetry }: AttachmentStripProps): ReactNode {
	const intl = useOrchbeeIntl();
	const remove = intl.formatMessage(messages.attachmentRemoveShort);
	return (
		<ul aria-label={intl.formatMessage(messages.attachmentsLabel)} className={styles['root']}>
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
		</ul>
	);
}
