import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	ViewProgress,
} from '@orchbee/ui/components';
import type * as React from 'react';

import type { WorkbenchWebPagePopup } from '../../../../../../../../../../types/workbench-web-pages';
import styles from './WebPagePopupHeader.module.css';

interface WebPagePopupHeaderProps {
	/** Gives the window the header, whose height the popup below it leaves free. */
	readonly headerRef: (element: HTMLDivElement | null) => void;
	readonly onClose: () => void;
	readonly popup: WorkbenchWebPagePopup;
	/** The site the popup is at; empty while it has no address of its own. */
	readonly site: string;
}

/**
 * The header over a page's popup, as a sign-in opens: the site it is at, its title, and the one way
 * out of it, since a popup has no navigation. A line runs along its bottom while the popup loads.
 */
export function WebPagePopupHeader({
	headerRef,
	onClose,
	popup,
	site,
}: WebPagePopupHeaderProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const close = intl.formatMessage(webPageMessages.popupClose);
	return (
		<div className={styles['root']} data-slot='web-page-popup-header' ref={headerRef}>
			<div className={styles['text']}>
				{site === '' ? null : <span className={styles['site']}>{site}</span>}
				<span className={styles['title']}>{popup.title}</span>
			</div>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={close}
							className={styles['close']}
							size='icon-xs'
							variant='ghost'
							onClick={onClose}
						/>
					}
				>
					<ProductIcon name='close' />
				</TooltipTrigger>
				{/* Above the header, since what covers the popup makes it a still. */}
				<TooltipContent side='top'>{close}</TooltipContent>
			</Tooltip>
			{popup.loading ? (
				<div className={styles['progress']}>
					<ViewProgress label={intl.formatMessage(webPageMessages.loading)} />
				</div>
			) : null}
		</div>
	);
}
