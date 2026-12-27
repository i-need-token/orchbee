import {
	ContextMenu,
	ContextMenuCheckboxItem,
	ContextMenuContent,
	ContextMenuShortcut,
	ContextMenuTrigger,
} from '@orchbee/ui/components';
import type { ReactElement, ReactNode, RefObject } from 'react';

import { useMenuChoice } from '../../../../../view-section';
import type { GraphColumns } from '../../../../model/graph-columns';
import type { GraphColumnChoice } from '../../../../utils/columnChoices';
import styles from './GitGraphColumnsMenu.module.css';

interface GitGraphColumnsMenuProps {
	/** The columns beside the message, as the view's menu lists them too. */
	readonly choices: readonly GraphColumnChoice[];
	/** The row of headings, which the list draws and the menu opens on. */
	readonly headings: ReactElement;
	/** The list, which gets the keys back as the menu leaves. */
	readonly list: RefObject<HTMLElement | null>;
	readonly onChange: (change: Partial<GraphColumns>) => void;
	/** Holds the row of headings. */
	readonly reference: RefObject<HTMLDivElement | null>;
}

/**
 * The list's row of headings with the menu that a right-click or a long press on it opens: a check
 * on each column beside the message that is left on. A chosen row runs as the closed menu leaves,
 * with the keys back in the list.
 */
export function GitGraphColumnsMenu({
	choices,
	headings,
	list,
	onChange,
	reference,
}: GitGraphColumnsMenuProps): ReactNode {
	const { choose, finalFocus } = useMenuChoice(list);
	return (
		<ContextMenu>
			<ContextMenuTrigger ref={reference} render={headings} />
			<ContextMenuContent finalFocus={finalFocus}>
				{choices.map(({ checked, column, label, note }) => (
					<ContextMenuCheckboxItem
						checked={checked}
						closeOnClick
						key={column}
						onClick={() => choose(() => onChange({ [column]: !checked }))}
					>
						<span className={styles['label']}>{label}</span>
						{note === undefined ? null : (
							<ContextMenuShortcut className={styles['note']}>{note}</ContextMenuShortcut>
						)}
					</ContextMenuCheckboxItem>
				))}
			</ContextMenuContent>
		</ContextMenu>
	);
}
