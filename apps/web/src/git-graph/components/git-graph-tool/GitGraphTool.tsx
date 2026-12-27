import {
	Button,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './GitGraphTool.module.css';

interface GitGraphToolProps {
	readonly disabled?: boolean | undefined;
	readonly icon: ProductIconName;
	/** Whether it stands in a field, which has less room. */
	readonly inField?: boolean | undefined;
	/** Its accessible name and its tooltip. */
	readonly label: string;
	readonly onBlur?: (() => void) | undefined;
	readonly onClick?: (() => void) | undefined;
	/** Whether it opens the menu it belongs to. */
	readonly opensMenu?: boolean | undefined;
	/** For one that is on or off: which of the two. */
	readonly pressed?: boolean | undefined;
	/** Whether it is a tool of a row or of a list's heading, which is a smaller tile. */
	readonly row?: boolean | undefined;
	/** For one whose icon turns while what it asked for is under way: whether it is. */
	readonly turning?: boolean | undefined;
}

/** A button of the graph that is an icon alone, whose tooltip names it. */
export function GitGraphTool({
	disabled,
	icon,
	inField = false,
	label,
	onBlur,
	onClick,
	opensMenu = false,
	pressed,
	row = false,
	turning,
}: GitGraphToolProps): ReactNode {
	const small = inField ? styles['inField'] : styles['row'];
	const glyph = <ProductIcon name={icon} />;
	const button = (
		<Button
			aria-label={label}
			aria-pressed={pressed}
			className={inField || row ? small : styles['tool']}
			disabled={disabled}
			size='icon-xs'
			variant='ghost'
			onBlur={onBlur}
			onClick={onClick}
		/>
	);
	return (
		<Tooltip>
			<TooltipTrigger render={opensMenu ? <DropdownMenuTrigger render={button} /> : button}>
				{turning === undefined ? (
					glyph
				) : (
					<span className={styles['glyph']} data-turning={turning ? '' : undefined}>
						{glyph}
					</span>
				)}
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}
