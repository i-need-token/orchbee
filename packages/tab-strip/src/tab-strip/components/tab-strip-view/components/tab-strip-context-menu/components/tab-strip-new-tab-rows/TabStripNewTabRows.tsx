import { ContextMenuItem, ContextMenuShortcut, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { TabStripNewTabChoice } from '../../../../../../types/tab-strip-options';

interface TabStripNewTabRowsProps {
	readonly choices: readonly TabStripNewTabChoice[];
	readonly onChoose: (choice: TabStripNewTabChoice) => void;
}

/** One row for each choice. */
export function TabStripNewTabRows({ choices, onChoose }: TabStripNewTabRowsProps): ReactNode {
	return choices.map((choice) => (
		<ContextMenuItem key={choice.id} onClick={() => onChoose(choice)}>
			{choice.leadingMark ?? <ProductIcon name={choice.icon} size='menu-leading' />}
			{choice.label}
			{choice.note === undefined ? null : <ContextMenuShortcut>{choice.note}</ContextMenuShortcut>}
		</ContextMenuItem>
	));
}
