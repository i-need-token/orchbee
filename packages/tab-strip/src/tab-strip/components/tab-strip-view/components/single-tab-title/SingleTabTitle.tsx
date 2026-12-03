import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useRef, type ReactNode } from 'react';
import { useTabStripMessages } from '../../../../hooks/useTabStripMessages';
import type { TabStripSingleTabTitle } from '../../../../types/tab-strip-options';
import type { TabStripViewModel } from '../../../../types/tab-strip-view-model';
import styles from './SingleTabTitle.module.css';

/** The title stands for the only Tab and uses the strip's registered Actions and menus. */
export function SingleTabTitle({
	title,
	view,
}: {
	readonly title: TabStripSingleTabTitle;
	readonly view: TabStripViewModel;
}): ReactNode {
	const messages = useTabStripMessages();
	const openAtPress = useRef(false);
	const newTabOpen = view.menu?.kind === 'new-tab';
	const canCreate =
		view.actions.getCreationAvailability({ kind: 'new-tab', groupId: null }).kind === 'enabled';
	return (
		<div className={styles['row']} data-slot='tab-strip-title-row'>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							aria-label={title.accessibleName}
							aria-haspopup='menu'
							className={styles['title']}
							data-tab-id={title.tabId}
							data-tab-strip-roving-key={view.rovingFocusKey ?? undefined}
							type='button'
							onClick={title.focusContent}
							onContextMenu={(event) =>
								view.setMenu({ kind: 'tab', id: title.tabId, x: event.clientX, y: event.clientY })
							}
							onKeyDown={(event) => {
								if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
									view.onTabKeyDown(event, title.tabId);
								}
							}}
						/>
					}
				>
					<span className={styles['icon']}>{title.icon}</span>
					<span className={styles['name']}>{title.name}</span>
					{title.detail === undefined ? null : (
						<span className={styles['detail']}>{title.detail}</span>
					)}
				</TooltipTrigger>
				<TooltipContent side='bottom'>{title.accessibleName}</TooltipContent>
			</Tooltip>
			{title.relatedAction}
			<Button
				aria-expanded={view.newTabMenuAvailable ? newTabOpen : undefined}
				aria-label={messages.newTab}
				aria-haspopup={view.newTabMenuAvailable ? 'menu' : undefined}
				disabled={!canCreate}
				size='sm'
				variant='ghost'
				onPointerDown={() => {
					openAtPress.current = newTabOpen;
				}}
				onClick={(event) => {
					const wasOpen = openAtPress.current;
					openAtPress.current = false;
					if (wasOpen) return;
					// Without a choice to make, the click makes the Tab, as the strip's + does.
					if (!view.newTabMenuAvailable) {
						view.addTab();
						return;
					}
					const bounds = event.currentTarget.getBoundingClientRect();
					event.currentTarget.dispatchEvent(
						new MouseEvent('contextmenu', {
							bubbles: true,
							cancelable: true,
							clientX: bounds.left,
							clientY: bounds.bottom,
						}),
					);
				}}
				onContextMenu={(event) => {
					if (view.newTabMenuAvailable) {
						view.setMenu({ kind: 'new-tab', x: event.clientX, y: event.clientY });
					}
				}}
			>
				<ProductIcon name='add' />
				{title.newTabLabel}
			</Button>
		</div>
	);
}
