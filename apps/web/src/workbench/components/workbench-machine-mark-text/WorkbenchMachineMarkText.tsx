import * as React from 'react';

import { machineColorValue } from '../../../machine-color';
import type { WorkbenchMachineMark } from '../../types/workbench-other-machines';
import styles from './WorkbenchMachineMarkText.module.css';

/** The characters a shortened machine name keeps at its end. */
const KEPT_END = 3;
/** The characters a mark at a line's end keeps whole: a longer name shortens before the title. */
const LINE_END_WHOLE = 8;

/** The context that measures the ellipsis in a mark's font, made by the first mark that shortens. */
let measuring: CanvasRenderingContext2D | null | undefined;

interface WorkbenchMachineMarkTextProps {
	/** Beside a glyph, the mark sits on the glyph's center line, as the title it follows does (G19). */
	readonly besideGlyph?: boolean | undefined;
	/**
	 * Folded to `@` alone, in the machine's color, for a list whose rows each name a machine: there
	 * the names would take the titles' room. The mark shows its name while its host, the ancestor
	 * marked `data-machine-mark-host`, is current, under the pointer, focused or has its menu open.
	 */
	readonly folds?: boolean | undefined;
	/**
	 * At the end of its line, apart from the title, as in a page's address bar and an Agent's row: the
	 * mark has no cap, a name of up to eight characters stays whole, and a longer one keeps more of its
	 * start.
	 */
	readonly lineEnd?: boolean | undefined;
	readonly mark: WorkbenchMachineMark;
}

/**
 * `@` and a machine's name after a title, in the machine's color and the regular weight of the line
 * it stands in, as the TUI writes the machine a level runs on. A mark without a machine color, this
 * computer's or a machine no longer saved, is `data-plain` and takes the line's color; where the
 * title's color differs from its line's, the place that shows both gives the mark the title's.
 * Short of room the mark gives way before the title: a name over twelve characters shortens
 * first, in its middle, so that `@`, an ellipsis and its last three characters stay, and only then
 * does the title shorten. At a line's end the mark shows the whole name while there is room. A mark
 * that folds is `@` alone until its host asks for the name, and then reads as any other.
 *
 * The mark only names its machine: a press on it is a press on the row, Tab or header it stands in,
 * whose own menu holds Change machine.
 */
export function WorkbenchMachineMarkText({
	besideGlyph = false,
	folds = false,
	lineEnd = false,
	mark,
}: WorkbenchMachineMarkTextProps): React.ReactNode {
	const headRef = React.useRef<HTMLSpanElement>(null);
	const characters = [...mark.name];
	const head = characters.slice(0, -KEPT_END).join('');
	const end = characters.slice(-KEPT_END).join('');
	const fitted = useFittedMark(headRef, head, end);
	const color = mark.color === null ? undefined : machineColorValue(mark.color);
	const plain = mark.color === null ? '' : undefined;
	const shortens = head === '' || (lineEnd && characters.length <= LINE_END_WHOLE) ? undefined : '';
	return (
		<span
			className={styles['mark']}
			data-beside-glyph={besideGlyph || undefined}
			data-fitted={fitted === undefined ? undefined : ''}
			data-folds={folds || undefined}
			data-line-end={lineEnd || undefined}
			data-plain={plain}
			data-shortens={shortens}
			data-slot='workbench-machine-mark'
			style={{ '--ob-comp-machine-color': color }}
		>
			<span ref={headRef} className={styles['head']}>{`@${head}`}</span>
			<span className={styles['end']}>{end}</span>
			{fitted === undefined ? null : (
				<span aria-hidden='true' className={styles['fitted']}>
					{fitted}
				</span>
			)}
		</span>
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
