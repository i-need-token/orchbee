import {
	DropdownMenu,
	DropdownMenuTrigger,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { machineColorValue } from '../../../machine-color';
import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import type { WorkbenchMachineMark } from '../../types/workbench-other-machines';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchMachineMarkText.module.css';

/** The characters a shortened machine name keeps at its end. */
const KEPT_END = 3;

interface WorkbenchMachineMarkTextProps {
	/** Beside a glyph, the mark sits on the glyph's center line, as the title it follows does (G19). */
	readonly besideGlyph?: boolean | undefined;
	readonly mark: WorkbenchMachineMark;
	/**
	 * The Change machine entry of the level the mark names, which a press on the mark opens beneath
	 * it; absent, the mark only names its machine.
	 */
	readonly menu?: WorkbenchActionMenuEntry | undefined;
}

/** What a press on a mark opens: its level's Change machine list, as the whole of a menu. */
interface MarkList {
	readonly entries: readonly WorkbenchActionMenuEntry[];
	readonly label: string;
	readonly onOpenChange: ((open: boolean) => void) | undefined;
}

/**
 * `@` and a machine's name after a title, in the machine's color and the regular weight of the line
 * it stands in, as the TUI writes the machine a level runs on. A mark without a machine color, this
 * computer's or a machine no longer saved, is `data-plain` and takes the line's color; where the
 * title's color differs from its line's, the place that shows both gives the mark the title's.
 * Short of room the mark gives way before the title: a name over twelve characters shortens
 * first, in its middle, so that `@`, an ellipsis and its last three characters stay, and only then
 * does the title shorten.
 *
 * Given its level's Change machine entry, the mark is a button that underlines under the pointer and
 * names Change machine in its tooltip: a press opens the same list beneath it, with its query past
 * eight saved machines, and leaves the row, Tab or header it stands in alone, while the secondary
 * button still opens that place's own menu. It is no stop of the keyboard, which reaches the list
 * through those menus.
 */
export function WorkbenchMachineMarkText({
	besideGlyph = false,
	mark,
	menu,
}: WorkbenchMachineMarkTextProps): React.ReactNode {
	const triggerRef = React.useRef<HTMLButtonElement>(null);
	const characters = [...mark.name];
	const head = characters.slice(0, -KEPT_END).join('');
	const color = mark.color === null ? undefined : machineColorValue(mark.color);
	const plain = mark.color === null ? '' : undefined;
	const shortens = head === '' ? undefined : '';
	const parts = (
		<>
			<span className={styles['head']}>@{head}</span>
			<span className={styles['end']}>{characters.slice(-KEPT_END).join('')}</span>
		</>
	);
	const list = menu === undefined ? undefined : markList(menu);
	if (list === undefined) {
		return (
			<span
				className={styles['mark']}
				data-beside-glyph={besideGlyph || undefined}
				data-plain={plain}
				data-shortens={shortens}
				data-slot='workbench-machine-mark'
				style={{ '--ob-comp-machine-color': color }}
			>
				{parts}
			</span>
		);
	}
	// A dialog the list opened, such as the question before a restart, keeps the focus it takes as
	// the list closes; Base UI would otherwise return it to the mark.
	const finalFocus = (): boolean => {
		const document = triggerRef.current?.ownerDocument;
		return (
			document !== undefined &&
			document.querySelector('[role="dialog"], [role="alertdialog"]') === null
		);
	};
	return (
		<Tooltip>
			<DropdownMenu onOpenChange={(open) => list.onOpenChange?.(open)}>
				<DropdownMenuTrigger
					ref={triggerRef}
					render={
						<TooltipTrigger
							render={
								<button
									aria-label={`${list.label}: @${mark.name}`}
									className={styles['mark']}
									data-beside-glyph={besideGlyph || undefined}
									data-navigation-reorder-excluded='true'
									data-plain={plain}
									data-shortens={shortens}
									data-slot='workbench-machine-mark'
									style={{ '--ob-comp-machine-color': color }}
									tabIndex={-1}
									type='button'
									onClick={(event) => event.stopPropagation()}
									onDoubleClick={(event) => event.stopPropagation()}
									onPointerDown={(event) => {
										if (event.button === 0) event.stopPropagation();
									}}
								/>
							}
						/>
					}
				>
					{parts}
				</DropdownMenuTrigger>
				<WorkbenchActionDropdownMenuContent
					align='start'
					entries={list.entries}
					finalFocus={finalFocus}
					side='bottom'
				/>
			</DropdownMenu>
			<TooltipContent side='bottom'>{list.label}</TooltipContent>
		</Tooltip>
	);
}

/** The list a level's Change machine entry opens as a submenu, laid out as a menu of its own. */
function markList(entry: WorkbenchActionMenuEntry): MarkList | undefined {
	switch (entry.kind) {
		case 'submenu':
			return {
				entries: entry.groups.map((group) => ({ ...group, kind: 'group' as const })),
				label: entry.label,
				onOpenChange: entry.onOpenChange,
			};
		case 'search-submenu':
			return {
				entries: [
					{
						emptyLabel: entry.emptyLabel,
						groups: entry.groups,
						id: entry.id,
						kind: 'catalog',
						searchLabel: entry.searchLabel,
					},
				],
				label: entry.label,
				onOpenChange: entry.onOpenChange,
			};
		// A Workspace in a linked worktree keeps its machine, and its one row says why.
		case 'command':
			return { entries: [entry], label: entry.label, onOpenChange: undefined };
		case 'catalog':
		case 'group':
		case 'separator':
			return undefined;
	}
}
