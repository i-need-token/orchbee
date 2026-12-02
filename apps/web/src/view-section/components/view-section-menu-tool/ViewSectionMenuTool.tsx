import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import { useMenuChoice, type MenuChoice } from '../../useMenuChoice';
import styles from './ViewSectionMenuTool.module.css';

interface ViewSectionMenuToolProps {
	readonly icon: ProductIconName;
	/** The button's name and tooltip. */
	readonly label: string;
	/** The menu's rows, made as it opens. A row hands what it runs to `choose`. */
	readonly menu: (choose: MenuChoice['choose']) => ReactNode;
}

/** One of a section header's title Actions that opens a menu, such as VS Code's More Actions. */
export function ViewSectionMenuTool({ icon, label, menu }: ViewSectionMenuToolProps): ReactNode {
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const { choose, finalFocus } = useMenuChoice(trigger);
	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<DropdownMenuTrigger
							render={
								<button aria-label={label} className={styles['tool']} ref={trigger} type='button' />
							}
						/>
					}
				>
					<ProductIcon name={icon} size='section-action' />
				</TooltipTrigger>
				<TooltipContent side='bottom'>{label}</TooltipContent>
			</Tooltip>
			{open ? (
				<DropdownMenuContent align='end' className={styles['menu']} finalFocus={finalFocus}>
					{menu(choose)}
				</DropdownMenuContent>
			) : null}
		</DropdownMenu>
	);
}
