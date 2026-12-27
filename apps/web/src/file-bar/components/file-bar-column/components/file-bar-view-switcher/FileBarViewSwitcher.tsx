import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import {
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { KeyboardEvent, ReactNode } from 'react';

import type { FileBarViewId } from '../../../../file-bar-layout';
import styles from './FileBarViewSwitcher.module.css';

const VIEW_ICONS: Readonly<Record<FileBarViewId, ProductIconName>> = {
	explorer: 'files',
	search: 'search',
	'source-control': 'source-control',
};

const VIEW_LABELS: Readonly<Record<FileBarViewId, MessageDescriptor>> = {
	explorer: fileBarMessages.explorer,
	search: fileBarMessages.search,
	'source-control': fileBarMessages.sourceControl,
};

/** The most changes Source Control's toggle writes out; more show as this number and a plus. */
const MAXIMUM_SHOWN_CHANGES = 99;

interface FileBarViewSwitcherProps {
	readonly activeView: FileBarViewId;
	/**
	 * The pending changes Source Control lists for the Workspace, which its toggle shows after its
	 * icon while there are any; null before they are known.
	 */
	readonly changes: number | null;
	/** Whether the keys are in the File Bar, where the selected toggle stands raised. */
	readonly holdsKeys: boolean;
	readonly onSelectView: (view: FileBarViewId) => void;
	readonly tabIdOf: (view: FileBarViewId) => string;
	/** The toggles to show, in the row's order. */
	readonly toggles: readonly FileBarViewId[];
	/** The active view's region, which the selected toggle controls. */
	readonly viewId: string;
}

/**
 * The File Bar's view toggles, as VS Code's activity bar shows them at the top of its Side Bar, drawn
 * as tabs: the selected one is the column's current view, raised while the keys are in the File Bar
 * and flat otherwise. ← and → move focus between them, Home and End to the ends, and Enter or Space
 * selects one; Tab leaves at the selected toggle. Source Control's toggle counts its pending changes
 * after its icon, as VS Code's badge does, in plain muted text rather than a badge, since nothing
 * there needs attention; its name says the count.
 */
export function FileBarViewSwitcher({
	activeView,
	changes,
	holdsKeys,
	onSelectView,
	tabIdOf,
	toggles,
	viewId,
}: FileBarViewSwitcherProps): ReactNode {
	const intl = useOrchbeeIntl();
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
		const current = tabs.findIndex((tab) => tab === event.target);
		if (current < 0) return;
		let next: number;
		switch (event.key) {
			case 'ArrowLeft':
				next = (current + tabs.length - 1) % tabs.length;
				break;
			case 'ArrowRight':
				next = (current + 1) % tabs.length;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = tabs.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		tabs[next]?.focus();
	});
	return (
		<div
			aria-label={intl.formatMessage(fileBarMessages.viewSwitcher)}
			className={styles['root']}
			data-holds-keys={holdsKeys ? '' : undefined}
			role='tablist'
			onKeyDown={onKeyDown}
		>
			{toggles.map((view) => {
				const label = intl.formatMessage(VIEW_LABELS[view]);
				const selected = view === activeView;
				const count = view === 'source-control' && changes !== null && changes > 0 ? changes : null;
				return (
					<Tooltip key={view}>
						{/* The trigger owns the element's id: one set on the button instead would replace
						    the id its tooltip knows it by, and the tooltip would never open. */}
						<TooltipTrigger
							id={tabIdOf(view)}
							render={
								<button
									aria-controls={selected ? viewId : undefined}
									aria-label={
										count === null
											? label
											: intl.formatMessage(fileBarMessages.sourceControlChanges, { count })
									}
									aria-selected={selected}
									className={styles['tab']}
									data-slot='file-bar-view-toggle'
									data-view={view}
									role='tab'
									tabIndex={selected ? 0 : -1}
									type='button'
									onClick={() => onSelectView(view)}
								/>
							}
						>
							<ProductIcon name={VIEW_ICONS[view]} />
							{count === null ? null : (
								<span className={styles['count']} data-slot='file-bar-view-count'>
									{count > MAXIMUM_SHOWN_CHANGES
										? intl.formatMessage(fileBarMessages.sourceControlChangesMore, {
												count: MAXIMUM_SHOWN_CHANGES,
											})
										: intl.formatNumber(count)}
								</span>
							)}
						</TooltipTrigger>
						<TooltipContent side='bottom'>{label}</TooltipContent>
					</Tooltip>
				);
			})}
		</div>
	);
}
