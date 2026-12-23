import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import { type ReactNode, useRef, useState } from 'react';

import type { TabStripMessages } from '../../../../types/tab-strip-messages';
import type { TabStripNewTabSection } from '../../../../types/tab-strip-options';
import { TabStripNewTabMenu } from '../tab-strip-context-menu/components/tab-strip-new-tab-menu/TabStripNewTabMenu';
import { TabStripControlButton } from '../horizontal-contents/components/tab-strip-control-button/TabStripControlButton';
import styles from './TabStripNewTabButtons.module.css';

interface TabStripNewTabButtonsProps {
	/** Whether a new Tab can start now. */
	readonly disabled?: boolean | undefined;
	readonly messages: TabStripMessages;
	/** Starts the default Tab, as the strip's + does. */
	readonly onNewTab: () => void;
	/** The New Tab menu's choices, which it offers with two of them or more. */
	readonly sections: readonly TabStripNewTabSection[] | undefined;
}

/**
 * The strip's New Tab button for a row whose Tabs end in tabs of the host's own, drawn after them as
 * the strip draws it after its last Tab: + starts the default Tab, and ⌄ below it, or a secondary
 * click or a long press on either part at the pointer, offers the New Tab menu.
 */
export function TabStripNewTabButtons({
	disabled = false,
	messages,
	onNewTab,
	sections,
}: TabStripNewTabButtonsProps): ReactNode {
	const [open, setOpen] = useState(false);
	// A press on ⌄ while its menu is open closes the menu, so its click opens nothing.
	const openAtPress = useRef(false);
	const menu =
		!disabled && (sections ?? []).reduce((count, section) => count + section.choices.length, 0) > 1;
	return (
		<ContextMenu disabled={!menu} open={open} onOpenChange={setOpen}>
			<ContextMenuTrigger className={styles['root']} data-slot='tab-strip-new-tab-buttons'>
				<TabStripControlButton
					aria-label={messages.newTab}
					disabled={disabled}
					icon={<ProductIcon name='add' />}
					tabIndex={0}
					variantClass='ct-new-tab'
					onClick={() => {
						// The release that ends a long press opens the menu, not a Tab.
						if (!open) onNewTab();
					}}
				/>
				{menu ? (
					<TabStripControlButton
						aria-expanded={open}
						aria-haspopup='menu'
						aria-label={messages.newTabMenu}
						icon={<ProductIcon name='chevron-down' />}
						tabIndex={0}
						variantClass='ct-new-tab-menu'
						onPointerDownCapture={() => {
							openAtPress.current = open;
						}}
						onClick={(event) => {
							if (openAtPress.current) {
								openAtPress.current = false;
								return;
							}
							// The menu opens below ⌄, as the strip's opens below its own.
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
					/>
				) : null}
			</ContextMenuTrigger>
			{/* It leaves at once, as the strip's does: the keys a press beside it takes can then go back. */}
			{open ? (
				<ContextMenuContent aria-label={messages.newTabMenu}>
					<TabStripNewTabMenu
						messages={messages}
						sections={sections}
						onChoose={(choice) => {
							choice.select();
							setOpen(false);
						}}
					/>
				</ContextMenuContent>
			) : null}
		</ContextMenu>
	);
}
