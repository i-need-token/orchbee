import {
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import { Fragment, type ReactNode, useState } from 'react';

import type { TabStripMessages } from '../../../../../../types/tab-strip-messages';
import type {
	TabStripNewTabChoice,
	TabStripNewTabSection,
} from '../../../../../../types/tab-strip-options';
import { TabStripNewTabRows } from '../tab-strip-new-tab-rows/TabStripNewTabRows';
import { TabStripNewTabSearch } from '../tab-strip-new-tab-search/TabStripNewTabSearch';

interface TabStripNewTabMenuProps {
	/** The strip's messages, which a host drawing the menu outside the strip passes. */
	readonly messages?: TabStripMessages | undefined;
	readonly onChoose: (choice: TabStripNewTabChoice) => void;
	readonly sections: readonly TabStripNewTabSection[] | undefined;
}

/**
 * The New Tab menu, section by section: a separator between sections and a section's heading above
 * its choices, or, for a section with a submenu icon, one row whose submenu lists its choices under a
 * search field. Mounted with the menu, it keeps the choices the menu opened with, so a later change
 * of the host's choices moves no row under the pointer; only a submenu's list takes the later ones.
 */
export function TabStripNewTabMenu({
	messages,
	onChoose,
	sections,
}: TabStripNewTabMenuProps): ReactNode {
	const [shown] = useState(() => (sections ?? []).filter((section) => section.choices.length > 0));
	return shown.map((section, index) => (
		<Fragment key={section.id}>
			{index === 0 ? null : <ContextMenuSeparator />}
			{section.submenuIcon === undefined || section.label === undefined ? (
				<TabStripNewTabRows section={section} onChoose={onChoose} />
			) : (
				<ContextMenuSub>
					<ContextMenuSubTrigger>
						<ProductIcon name={section.submenuIcon} size='menu-leading' />
						{section.label}
					</ContextMenuSubTrigger>
					<ContextMenuSubContent aria-label={section.label}>
						<TabStripNewTabSearch
							choices={sections?.find(({ id }) => id === section.id)?.choices ?? section.choices}
							messages={messages}
							onChoose={onChoose}
						/>
					</ContextMenuSubContent>
				</ContextMenuSub>
			)}
		</Fragment>
	));
}
