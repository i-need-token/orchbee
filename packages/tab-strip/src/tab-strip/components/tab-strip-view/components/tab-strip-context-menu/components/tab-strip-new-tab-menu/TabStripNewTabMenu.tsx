import {
	ContextMenuGroup,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import { Fragment, type ReactNode, useState } from 'react';

import type {
	TabStripNewTabChoice,
	TabStripNewTabSection,
} from '../../../../../../types/tab-strip-options';
import { withLaterNewTabChoices } from '../../../../../../utils/new-tab-choices';
import { TabStripNewTabRows } from '../tab-strip-new-tab-rows/TabStripNewTabRows';
import { TabStripNewTabSearch } from '../tab-strip-new-tab-search/TabStripNewTabSearch';

interface TabStripNewTabMenuProps {
	readonly onChoose: (choice: TabStripNewTabChoice) => void;
	readonly sections: readonly TabStripNewTabSection[] | undefined;
}

/**
 * The New Tab menu, section by section: a separator between sections, and at the end of a section that
 * has less used choices the row whose submenu lists them. Mounted with the menu, it keeps the choices
 * the menu opened with, so a later change of the host's choices moves no row under the pointer; only a
 * submenu's list takes the later ones.
 */
export function TabStripNewTabMenu({
	onChoose,
	sections = [],
}: TabStripNewTabMenuProps): ReactNode {
	const [opened] = useState(() => sections.filter((section) => section.choices.length > 0));
	return withLaterNewTabChoices(opened, sections).map((section, index) => (
		<Fragment key={section.id}>
			{index === 0 ? null : <ContextMenuSeparator />}
			<ContextMenuGroup aria-label={section.label}>
				<TabStripNewTabRows choices={section.choices} onChoose={onChoose} />
				{section.more === undefined ? null : (
					<ContextMenuSub>
						<ContextMenuSubTrigger>
							<ProductIcon name={section.more.icon} size='menu-leading' />
							{section.more.label}
						</ContextMenuSubTrigger>
						<ContextMenuSubContent aria-label={section.more.label}>
							{section.more.search === undefined ? (
								<TabStripNewTabRows choices={section.more.choices} onChoose={onChoose} />
							) : (
								<TabStripNewTabSearch
									search={section.more.search}
									section={section}
									onChoose={onChoose}
								/>
							)}
						</ContextMenuSubContent>
					</ContextMenuSub>
				)}
			</ContextMenuGroup>
		</Fragment>
	));
}
