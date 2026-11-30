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
import { useState, type ReactNode } from 'react';

import styles from './ViewSectionMenuTool.module.css';

interface ViewSectionMenuToolProps {
	readonly icon: ProductIconName;
	/** The button's name and tooltip. */
	readonly label: string;
	/** The menu's rows, made as it opens. */
	readonly menu: () => ReactNode;
}

/** One of a section header's title Actions that opens a menu, such as VS Code's More Actions. */
export function ViewSectionMenuTool({ icon, label, menu }: ViewSectionMenuToolProps): ReactNode {
	const [open, setOpen] = useState(false);
	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<DropdownMenuTrigger
							render={<button aria-label={label} className={styles['tool']} type='button' />}
						/>
					}
				>
					<ProductIcon name={icon} size='section-action' />
				</TooltipTrigger>
				<TooltipContent side='bottom'>{label}</TooltipContent>
			</Tooltip>
			{open ? <DropdownMenuContent align='end'>{menu()}</DropdownMenuContent> : null}
		</DropdownMenu>
	);
}
