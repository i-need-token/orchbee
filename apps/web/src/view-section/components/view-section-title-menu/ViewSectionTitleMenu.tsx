import { fileBarMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	ContextMenu,
	ContextMenuCheckboxItem,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from '@orchbee/ui/components';
import { useRef, type ReactNode } from 'react';

import { useMenuChoice } from '../../useMenuChoice';
import type { ViewSectionViews } from '../../view-section-views';
import styles from './ViewSectionTitleMenu.module.css';

interface ViewSectionTitleMenuProps {
	/** The header. */
	readonly children: ReactNode;
	readonly views: ViewSectionViews;
}

/**
 * A section's header with VS Code's menu of a view's title, which a right-click, a long press or the
 * context menu key opens anywhere on it: hiding the view, then a checkbox for each view of the
 * container. A chosen row runs as the closed menu leaves, from where the keys were.
 */
export function ViewSectionTitleMenu({ children, views }: ViewSectionTitleMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const header = useRef<HTMLDivElement>(null);
	const focusBeforeMenu = useRef<HTMLElement | null>(null);
	const { choose, finalFocus } = useMenuChoice(focusBeforeMenu);
	const onOpenChange = (open: boolean): void => {
		if (!open) return;
		const element = header.current;
		const { activeElement = null, body = null } = element?.ownerDocument ?? {};
		focusBeforeMenu.current =
			activeElement instanceof HTMLElement && activeElement !== body
				? activeElement
				: (element?.querySelector<HTMLElement>('button') ?? null);
	};
	const own = views.toggles.find(({ id }) => id === views.id);
	return (
		<ContextMenu onOpenChange={onOpenChange}>
			<ContextMenuTrigger className={styles['root']} ref={header}>
				{children}
			</ContextMenuTrigger>
			<ContextMenuContent className={styles['menu']} finalFocus={finalFocus}>
				{own === undefined ? null : (
					<>
						<ContextMenuItem disabled={own.disabled} onClick={() => choose(own.run)}>
							{intl.formatMessage(fileBarMessages.hideView, { name: own.label })}
						</ContextMenuItem>
						<ContextMenuSeparator />
					</>
				)}
				{views.toggles.map(({ checked, disabled, id, label, run }) => (
					<ContextMenuCheckboxItem
						key={id}
						checked={checked}
						closeOnClick
						disabled={disabled}
						onClick={() => choose(run)}
					>
						{label}
					</ContextMenuCheckboxItem>
				))}
			</ContextMenuContent>
		</ContextMenu>
	);
}
