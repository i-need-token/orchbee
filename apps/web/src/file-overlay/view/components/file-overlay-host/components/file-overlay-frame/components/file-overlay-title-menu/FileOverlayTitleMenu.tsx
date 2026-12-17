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

import {
	frameKeys,
	keepFrameKeys,
	type FrameKeysArea,
} from '../../../../../../../../floating-frame';
import type {
	FileOverlayMenuCommand,
	FileOverlayTitleMenuEntry,
} from '../../../../../../file-overlay-contract';
import styles from './FileOverlayTitleMenu.module.css';

interface FileOverlayTitleMenuProps {
	/** Reads the menu's rows as it opens. */
	readonly entries: () => readonly FileOverlayTitleMenuEntry[];
	readonly icon: ProductIconName;
	/** Where the menu finds and gives back the keys; the overlay's frame it is in when absent. */
	readonly keysArea?: FrameKeysArea | undefined;
	/** VS Code's `…`, or the dropdown of a split button beside it. */
	readonly kind: 'dropdown' | 'more-actions';
	readonly label: string;
	/** The size of the row it stands in: the overlay's own, or a Panel's smaller title bar. */
	readonly size: 'icon-sm' | 'icon-xs';
}

interface TitleMenu {
	readonly entries: readonly FileOverlayTitleMenuEntry[];
	readonly open: boolean;
}

const CLOSED: TitleMenu = { entries: [], open: false };

/**
 * A menu of the editor title, such as VS Code's More Actions. It takes its rows as it opens and keeps
 * them while it closes. VS Code's menus give the keys back before a chosen item runs, so the item
 * finds them where they were in the overlay, or else on this button, and a quick input it opens
 * returns them there.
 */
export function FileOverlayTitleMenu({
	entries,
	icon,
	keysArea,
	kind,
	label,
	size,
}: FileOverlayTitleMenuProps): ReactNode {
	const triggerReference = useRef<HTMLButtonElement>(null);
	const keysReference = useRef<HTMLElement | null>(null);
	const [menu, setMenu] = useState<TitleMenu>(CLOSED);
	const keysNow = (): HTMLElement | null =>
		triggerReference.current === null ? null : frameKeys(triggerReference.current, keysArea);
	const onOpenChange = useMemoizedFn((open: boolean) => {
		if (!open) {
			setMenu((current) => ({ ...current, open: false }));
			return;
		}
		keysReference.current = keysNow();
		setMenu({ entries: entries(), open: true });
	});
	const keysBefore = (): HTMLElement | null => {
		const { current } = keysReference;
		return current?.isConnected === true ? current : triggerReference.current;
	};
	const choose = useMemoizedFn((entry: FileOverlayMenuCommand) => {
		keysBefore()?.focus({ preventScroll: true });
		entry.run();
		// The menu holds the keys until it has closed, so what the item gave them to waits for them.
		keysReference.current = keysNow() ?? keysReference.current;
	});
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const before = keysBefore();
		if (before === null) return false;
		const { activeElement, body } = before.ownerDocument;
		// A chosen item or a press outside has placed the keys already; Base UI would take them back.
		const placed =
			activeElement !== null &&
			activeElement !== body &&
			activeElement.closest('[role="menu"]') === null;
		return placed ? false : before;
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
									size={size}
									variant='ghost'
									onMouseDown={(event) => keepFrameKeys(event, keysArea)}
								/>
							}
						/>
					}
				>
					<ProductIcon name={icon} />
				</DropdownMenuTrigger>
				<DropdownMenuContent align='end' className={styles['menu']} finalFocus={finalFocus}>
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
						<DropdownMenuSubContent className={styles['menu']}>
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
