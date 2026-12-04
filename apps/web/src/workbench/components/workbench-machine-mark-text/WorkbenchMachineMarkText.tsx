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
import { workbenchMachineList } from '../../utils/workbenchMachineList';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchMachineMarkText.module.css';

/** The characters a shortened machine name keeps at its end. */
const KEPT_END = 3;

/** The context that measures the ellipsis in a mark's font, made by the first mark that shortens. */
let measuring: CanvasRenderingContext2D | null | undefined;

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
	const headRef = React.useRef<HTMLSpanElement>(null);
	const characters = [...mark.name];
	const head = characters.slice(0, -KEPT_END).join('');
	const end = characters.slice(-KEPT_END).join('');
	const fitted = useFittedMark(headRef, head, end);
	const color = mark.color === null ? undefined : machineColorValue(mark.color);
	const plain = mark.color === null ? '' : undefined;
	const shortens = head === '' ? undefined : '';
	const parts = (
		<>
			<span ref={headRef} className={styles['head']}>{`@${head}`}</span>
			<span className={styles['end']}>{end}</span>
			{fitted === undefined ? null : (
				<span aria-hidden='true' className={styles['fitted']}>
					{fitted}
				</span>
			)}
		</>
	);
	const list = menu === undefined ? undefined : workbenchMachineList(menu);
	if (list === undefined) {
		return (
			<span
				className={styles['mark']}
				data-beside-glyph={besideGlyph || undefined}
				data-fitted={fitted === undefined ? undefined : ''}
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
									data-fitted={fitted === undefined ? undefined : ''}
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

/**
 * The text a mark shows while its head overflows: `@`, the head's leading characters that fit
 * beside an ellipsis, the ellipsis and the kept end, so that nothing parts the ellipsis from the end,
 * as the TUI writes it; undefined while the head fits. The browser's own ellipsis would leave the
 * rest of a character's width before the end. The head keeps its whole text, unseen, which sizes
 * the mark and is what is read aloud.
 */
function useFittedMark(
	headRef: React.RefObject<HTMLSpanElement | null>,
	head: string,
	end: string,
): string | undefined {
	const [fitted, setFitted] = React.useState<string | undefined>(undefined);
	React.useLayoutEffect(() => {
		const element = headRef.current;
		const text = element?.firstChild;
		const view = element?.ownerDocument.defaultView;
		if (
			!element ||
			!view ||
			!(text instanceof view.Text) ||
			typeof view.ResizeObserver !== 'function'
		)
			return undefined;
		const characters = [...head];
		const range = element.ownerDocument.createRange();
		// The width of `@` and the head's first `count` characters as laid out.
		const width = (count: number): number => {
			range.setStart(text, 0);
			range.setEnd(text, 1 + characters.slice(0, count).join('').length);
			return range.getBoundingClientRect().width;
		};
		const fit = (): void => {
			measuring ??= element.ownerDocument.createElement('canvas').getContext('2d');
			if (element.scrollWidth <= element.clientWidth || !measuring) {
				setFitted(undefined);
				return;
			}
			measuring.font = view.getComputedStyle(element).font;
			const room = element.getBoundingClientRect().width - measuring.measureText('…').width;
			let kept = 0;
			let over = characters.length;
			while (kept < over) {
				const count = Math.ceil((kept + over) / 2);
				if (width(count) <= room) kept = count;
				else over = count - 1;
			}
			setFitted(`@${characters.slice(0, kept).join('')}…${end}`);
		};
		fit();
		const observer = new view.ResizeObserver(fit);
		observer.observe(element);
		return () => observer.disconnect();
	}, [headRef, head, end]);
	return fitted;
}
