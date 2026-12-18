import {
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuLabel,
	ContextMenuShortcut,
	ProductIcon,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	TabStripNewTabChoice,
	TabStripNewTabSection,
} from '../../../../../../types/tab-strip-options';

interface TabStripNewTabRowsProps {
	readonly onChoose: (choice: TabStripNewTabChoice) => void;
	readonly section: Pick<TabStripNewTabSection, 'choices' | 'label'>;
}

/** One section's rows under its heading. */
export function TabStripNewTabRows({ onChoose, section }: TabStripNewTabRowsProps): ReactNode {
	return (
		<ContextMenuGroup>
			{section.label === undefined ? null : <ContextMenuLabel>{section.label}</ContextMenuLabel>}
			{section.choices.map((choice) => (
				<ContextMenuItem key={choice.id} onClick={() => onChoose(choice)}>
					{choice.leadingMark ?? <ProductIcon name={choice.icon} size='menu-leading' />}
					{choice.label}
					{choice.note === undefined ? null : (
						<ContextMenuShortcut>{choice.note}</ContextMenuShortcut>
					)}
				</ContextMenuItem>
			))}
		</ContextMenuGroup>
	);
}
