import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useRef, type ReactNode } from 'react';

import styles from './StartName.module.css';

/** One of the things the name can be changed to. */
export interface StartNameOption<Id extends string> {
	readonly id: Id;
	readonly name: string;
	/** What stands under its name; null for none. */
	readonly detail: string | null;
	readonly mark: ReactNode;
}

interface StartNameProps<Id extends string> {
	/** What it names, as its button and its menu go by. */
	readonly label: string;
	readonly name: string;
	readonly mark: ReactNode;
	/** What it shows on hover; null for nothing. */
	readonly tip: string | null;
	/** What it can be changed to, the one it is among them. */
	readonly options: readonly StartNameOption<Id>[];
	readonly value: Id;
	/** Null where it cannot change. */
	readonly onChoose: ((id: Id) => void) | null;
	/** Hands the keys on once the menu closes with a choice. */
	readonly onChosen: () => void;
}

/** A name in the sentence of a new conversation, whose menu changes it where there is another to choose. */
export function StartName<Id extends string>({
	label,
	mark,
	name,
	onChoose,
	onChosen,
	options,
	tip,
	value,
}: StartNameProps<Id>): ReactNode {
	const took = useRef(false);
	const shown = (
		<>
			{mark === null ? null : <span className={styles['mark']}>{mark}</span>}
			{name}
		</>
	);
	if (onChoose === null || options.length < 2) {
		if (tip === null) return <span className={styles['name']}>{shown}</span>;
		return (
			<Tooltip>
				<TooltipTrigger render={<span className={styles['name']} />}>{shown}</TooltipTrigger>
				<TooltipContent>{tip}</TooltipContent>
			</Tooltip>
		);
	}
	return (
		<DropdownMenu
			onOpenChange={(open, { reason }) => {
				took.current = !open && reason === 'item-press';
			}}
		>
			<DropdownMenuTrigger
				render={
					<button aria-label={`${label}: ${name}`} className={styles['button']} type='button' />
				}
			>
				{shown}
				<span className={styles['chevron']}>
					<ProductIcon name='chevron-down' size='disclosure' />
				</span>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				aria-label={label}
				finalFocus={() => {
					if (!took.current) return true;
					onChosen();
					return false;
				}}
			>
				<DropdownMenuRadioGroup
					value={value}
					onValueChange={(chosen: Id) => {
						if (chosen !== value) onChoose(chosen);
					}}
				>
					{options.map((option) => (
						<DropdownMenuRadioItem key={option.id} closeOnClick value={option.id}>
							{option.mark === null ? null : (
								<span className={styles['optionMark']}>{option.mark}</span>
							)}
							<span className={styles['option']}>
								<span>{option.name}</span>
								{option.detail === null ? null : (
									<span className={styles['detail']}>{option.detail}</span>
								)}
							</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
