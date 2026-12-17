import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import * as React from 'react';

import type {
	WorkbenchWebPageDownload,
	WorkbenchWebPages,
} from '../../../../../../../../../../types/workbench-web-pages';
import styles from './WebPageDownloads.module.css';

interface WebPageDownloadsProps {
	readonly downloads: readonly WorkbenchWebPageDownload[];
	readonly pages: WorkbenchWebPages;
	/** The system whose file manager shows a download, as the command to show it names it. */
	readonly system: string;
}

/** How many of a page's last downloads show at once, the newest first. */
const SHOWN = 3;

/**
 * A page's downloads into this computer's Downloads folder, one line each above the page: how far a
 * running one is, with Cancel, and a finished one with the command that shows it in its folder, each
 * until the person dismisses it. A download the person cancelled leaves.
 */
export function WebPageDownloads({
	downloads,
	pages,
	system,
}: WebPageDownloadsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [dismissed, setDismissed] = React.useState<ReadonlySet<number>>(new Set());
	const shown = downloads
		.filter(({ downloadId, state }) => state !== 'cancelled' && !dismissed.has(downloadId))
		.slice(-SHOWN)
		.reverse();
	if (shown.length === 0) return null;
	const iconButton = (
		key: string,
		icon: ProductIconName,
		label: string,
		onPress: () => void,
	): React.ReactNode => (
		<Tooltip key={key}>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['action']}
						size='icon-xs'
						variant='ghost'
						onClick={onPress}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			{/* Above the line, since what covers the page makes it a still. */}
			<TooltipContent side='top'>{label}</TooltipContent>
		</Tooltip>
	);
	const dismiss = (downloadId: number): void =>
		setDismissed((before) => new Set(before).add(downloadId));
	return (
		<div className={styles['root']} data-slot='web-page-downloads'>
			{shown.map((download) => {
				const { downloadId, fileName, receivedBytes, state, totalBytes } = download;
				const dismissButton = iconButton(
					'dismiss',
					'close',
					intl.formatMessage(webPageMessages.downloadDismiss),
					() => dismiss(downloadId),
				);
				if (state === 'progressing') {
					return (
						<div className={styles['download']} key={downloadId}>
							<ProductIcon name='arrow-down' />
							<span className={styles['text']}>
								{intl.formatMessage(webPageMessages.downloadProgressing, { fileName })}
							</span>
							{totalBytes === null || totalBytes === 0 ? null : (
								<span className={styles['progress']}>
									{intl.formatNumber(Math.min(1, receivedBytes / totalBytes), {
										maximumFractionDigits: 0,
										style: 'percent',
									})}
								</span>
							)}
							{iconButton(
								'cancel',
								'close',
								intl.formatMessage(webPageMessages.downloadCancel),
								() => pages.cancelDownload(downloadId),
							)}
						</div>
					);
				}
				if (state === 'completed') {
					return (
						<div className={styles['download']} key={downloadId}>
							<ProductIcon name='check' />
							<span className={styles['text']}>
								{intl.formatMessage(webPageMessages.downloadCompleted, { fileName })}
							</span>
							<Button size='xs' variant='ghost' onClick={() => pages.revealDownload(downloadId)}>
								{intl.formatMessage(webPageMessages.downloadShowInFolder, { system })}
							</Button>
							{dismissButton}
						</div>
					);
				}
				return (
					<div className={styles['download']} data-failed='' key={downloadId}>
						<ProductIcon name='error' />
						<span className={styles['text']}>
							{intl.formatMessage(webPageMessages.downloadFailed, { fileName })}
						</span>
						{dismissButton}
					</div>
				);
			})}
		</div>
	);
}
