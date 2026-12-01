import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	Button,
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import type {
	FileOverlayMenuCommand,
	FileOverlayTitleMenuEntry,
} from '../../../../../../../../file-overlay-contract';
import styles from './FileOverlayTitleMenu.module.css';

interface FileOverlayTitleMenuProps {
	/** Reads the menu's rows as it opens. */
	readonly entries: () => readonly FileOverlayTitleMenuEntry[];
	readonly icon: ProductIconName;
	/** VS Code's `…`, or the dropdown of a split button beside it. */
	readonly kind: 'dropdown' | 'more-actions';
	readonly label: string;
}

interface TitleMenu {
	readonly entries: readonly FileOverlayTitleMenuEntry[];
	readonly open: boolean;
}

const CLOSED: TitleMenu = { entries: [], open: false };

/**
 * A menu of the editor title, such as VS Code's More Actions. It takes its rows as it opens and keeps
 * them while it closes. VS Code's menus give the keys back before a chosen item runs, so the item
 * finds them on this button, where a quick input it opens returns them.
 */
export function FileOverlayTitleMenu({
	entries,
	icon,
	kind,
	label,
}: FileOverlayTitleMenuProps): ReactNode {
	const triggerReference = useRef<HTMLButtonElement>(null);
	const [menu, setMenu] = useState<TitleMenu>(CLOSED);
	const onOpenChange = useMemoizedFn((open: boolean) => {
		if (open) setMenu({ entries: entries(), open: true });
		else setMenu((current) => ({ ...current, open: false }));
	});
	const choose = useMemoizedFn((entry: FileOverlayMenuCommand) => {
		triggerReference.current?.focus({ preventScroll: true });
		entry.run();
	});
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const trigger = triggerReference.current;
		if (trigger === null) return false;
		const { activeElement, body } = trigger.ownerDocument;
		// A chosen item or a press outside has placed the keys already; Base UI would take them back.
		const placed =
			activeElement !== null &&
			activeElement !== body &&
			activeElement.closest('[role="menu"]') === null;
		return placed ? false : trigger;
	});
	return (
		<Tooltip>
			<DropdownMenu open={menu.open} onOpenChange={onOpenChange}>
				<DropdownMenuTrigger
					render={
						<TooltipTrigger
							render={
								<Button
									aria-label={label}
									className={styles['trigger']}
									data-kind={kind}
									data-slot={`file-overlay-${kind}`}
									ref={triggerReference}
									size='icon-sm'
									variant='ghost'
								/>
							}
						/>
					}
				>
					<ProductIcon name={icon} />
				</DropdownMenuTrigger>
				<DropdownMenuContent align='end' finalFocus={finalFocus}>
					<TitleMenuRows entries={menu.entries} onChoose={choose} />
				</DropdownMenuContent>
			</DropdownMenu>
			<TooltipContent align='end' side='bottom'>
				{label}
			</TooltipContent>
		</Tooltip>
	);
}

interface TitleMenuRowsProps {
	readonly entries: readonly FileOverlayTitleMenuEntry[];
	readonly onChoose: (entry: FileOverlayMenuCommand) => void;
}

function TitleMenuRows({ entries, onChoose }: TitleMenuRowsProps): ReactNode {
	return entries.map((entry) => {
		switch (entry.kind) {
			case 'separator':
				return <DropdownMenuSeparator key={entry.id} />;
			case 'submenu':
				return (
					<DropdownMenuSub key={entry.id}>
						<DropdownMenuSubTrigger>{entry.label}</DropdownMenuSubTrigger>
						<DropdownMenuSubContent>
							<TitleMenuRows entries={entry.entries} onChoose={onChoose} />
						</DropdownMenuSubContent>
					</DropdownMenuSub>
				);
			case 'command': {
				const { checked, disabled, id, label, shortcut } = entry;
				const row = (
					<>
						{label}
						{shortcut === undefined ? null : (
							<DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>
						)}
					</>
				);
				return checked === undefined ? (
					<DropdownMenuItem disabled={disabled} key={id} onClick={() => onChoose(entry)}>
						{row}
					</DropdownMenuItem>
				) : (
					<DropdownMenuCheckboxItem
						checked={checked}
						closeOnClick
						disabled={disabled}
						key={id}
						onClick={() => onChoose(entry)}
					>
						{row}
					</DropdownMenuCheckboxItem>
				);
			}
		}
	});
}
