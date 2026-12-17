import { useMemoizedFn } from '@orchbee/foundation/react';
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
} from '../../../../types/workbench-web-pages';
import styles from './WebPageDownloads.module.css';

interface WebPageDownloadsProps {
	readonly downloads: readonly WorkbenchWebPageDownload[];
	readonly pages: WorkbenchWebPages;
	/** The system whose file manager shows a download, as the command to show it names it. */
	readonly system: string;
}

/** How many of a page's last downloads show at once, the newest first. */
const SHOWN = 3;

/** How long a finished download's line stays, as Chrome's does, while nobody is on it. */
const FINISHED_MILLISECONDS = 5_000;

/**
 * A page's downloads into this computer's Downloads folder, one line each above the page: how far a
 * running one is, with Cancel; a finished one, with the command that shows it in its folder, for a
 * few seconds; and a failed one until the person dismisses it. A download the person cancelled
 * leaves.
 */
export function WebPageDownloads({
	downloads,
	pages,
	system,
}: WebPageDownloadsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const shown = downloads
		.filter(({ state }) => state !== 'cancelled')
		.slice(-SHOWN)
		.reverse();
	if (shown.length === 0) return null;
	return (
		<div className={styles['root']} data-slot='web-page-downloads'>
			{shown.map((download) => {
				const { downloadId, fileName, receivedBytes, state, totalBytes } = download;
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
							<DownloadAction
								icon='close'
								label={intl.formatMessage(webPageMessages.downloadCancel)}
								onPress={() => pages.cancelDownload(downloadId)}
							/>
						</div>
					);
				}
				if (state === 'completed') {
					return (
						<FinishedDownload key={downloadId} onLeave={() => pages.dismissDownload(downloadId)}>
							<ProductIcon name='check' />
							<span className={styles['text']}>
								{intl.formatMessage(webPageMessages.downloadCompleted, { fileName })}
							</span>
							<Button size='xs' variant='ghost' onClick={() => pages.revealDownload(downloadId)}>
								{intl.formatMessage(webPageMessages.downloadShowInFolder, { system })}
							</Button>
							<DownloadAction
								icon='close'
								label={intl.formatMessage(webPageMessages.downloadDismiss)}
								onPress={() => pages.dismissDownload(downloadId)}
							/>
						</FinishedDownload>
					);
				}
				return (
					<div className={styles['download']} data-failed='' key={downloadId}>
						<ProductIcon name='error' />
						<span className={styles['text']}>
							{intl.formatMessage(webPageMessages.downloadFailed, { fileName })}
						</span>
						<DownloadAction
							icon='close'
							label={intl.formatMessage(webPageMessages.downloadDismiss)}
							onPress={() => pages.dismissDownload(downloadId)}
						/>
					</div>
				);
			})}
		</div>
	);
}

interface FinishedDownloadProps {
	readonly children: React.ReactNode;
	readonly onLeave: () => void;
}

/** A finished download's line, which leaves by itself unless the pointer or the keyboard is on it. */
function FinishedDownload({ children, onLeave }: FinishedDownloadProps): React.ReactNode {
	const [hovered, setHovered] = React.useState(false);
	const [focused, setFocused] = React.useState(false);
	const held = hovered || focused;
	const leave = useMemoizedFn(onLeave);
	React.useEffect(() => {
		if (held) return undefined;
		const timer = setTimeout(leave, FINISHED_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [held, leave]);
	return (
		<div
			className={styles['download']}
			onBlur={() => setFocused(false)}
			onFocus={() => setFocused(true)}
			onPointerEnter={() => setHovered(true)}
			onPointerLeave={() => setHovered(false)}
		>
			{children}
		</div>
	);
}

interface DownloadActionProps {
	readonly icon: ProductIconName;
	readonly label: string;
	readonly onPress: () => void;
}

/** An icon button at the end of a download's line. */
function DownloadAction({ icon, label, onPress }: DownloadActionProps): React.ReactNode {
	return (
		<Tooltip>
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
}
