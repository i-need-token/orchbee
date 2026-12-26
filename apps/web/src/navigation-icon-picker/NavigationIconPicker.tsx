import { Button, Popover, PopoverContent } from '@orchbee/ui/components';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import {
	NAVIGATION_ICON_SHAPES,
	NAVIGATION_ICON_SYMBOL_IDS,
	randomNavigationIconColor,
	resolveNavigationIcon,
	type NavigationIconChoice,
	type NavigationIconPicture,
} from '../navigation-icon';
import { NavigationIconColorArea } from './components/navigation-icon-color-area/NavigationIconColorArea';
import { NavigationIconColorField } from './components/navigation-icon-color-field/NavigationIconColorField';
import { NavigationIconImage } from './components/navigation-icon-image/NavigationIconImage';
import { NavigationIconLetters } from './components/navigation-icon-letters/NavigationIconLetters';
import { NavigationIconOptions } from './components/navigation-icon-options/NavigationIconOptions';
import { NavigationIconSymbols } from './components/navigation-icon-symbols/NavigationIconSymbols';
import { useColorHsv } from './hooks/useColorHsv';
import type { NavigationIconPickerMessages } from './navigation-icon-picker-messages';
import styles from './NavigationIconPicker.module.css';

/** The kinds of picture, each on a page of its own, in the order of their tabs. */
const PAGES = ['text', 'symbols', 'shapes', 'image'] as const;
type Page = (typeof PAGES)[number];

/** One of the items at random, and another than the current one where there is another. */
function another<Item>(items: readonly Item[], current: Item | undefined): Item | undefined {
	const others = items.filter((item) => item !== current);
	return others[Math.floor(Math.random() * others.length)] ?? items[0];
}

interface NavigationIconPickerProps {
	/** The row of the Project or Workspace whose icon is chosen: the chooser opens beside it. */
	readonly anchor: () => Element | null;
	/** How far the chooser stands from that row, in pixels. */
	readonly anchorGap: number;
	/** The color the icon has while none is chosen. */
	readonly automaticColor: string;
	readonly choice: NavigationIconChoice | undefined;
	readonly messages: NavigationIconPickerMessages;
	/** The name of the Project or Workspace, whose characters the icon shows by itself. */
	readonly name: string;
	/** What takes focus once the chooser closes. */
	readonly returnFocus: () => HTMLElement | null;
	/**
	 * What the icon shows while no picture is chosen: the characters of the name, as a Workspace in a
	 * Project does; the folder, as a Workspace outside one does; or nothing, as a Project does.
	 */
	readonly unchosen: 'folder' | 'letters' | 'none';
	/** Takes a choice at once; null where nothing is chosen any more. */
	readonly onChoose: (choice: NavigationIconChoice | null) => void;
	readonly onClose: () => void;
}

/**
 * The chooser of a Project's or Workspace's icon, beside its row. The color is any color: a person
 * types its digits, drags along the strip of hues, or opens the area for saturation and brightness.
 * The picture is one of four kinds, each on a page: the icon's own characters, a symbol, a drawn
 * shape, or the person's own image, which has its own colors. Every choice shows on the row at once
 * and nothing needs saving; Random gives another color and, among symbols and shapes, another
 * picture. Escape or a press elsewhere closes the chooser.
 */
export function NavigationIconPicker({
	anchor,
	anchorGap,
	automaticColor,
	choice,
	messages,
	name,
	returnFocus,
	unchosen,
	onChoose,
	onClose,
}: NavigationIconPickerProps): ReactNode {
	const picture = choice?.picture;
	const color = choice?.color ?? automaticColor;
	// A Workspace outside a Project that has a color of its own shows the folder in it.
	const folderShown = picture === undefined && unchosen === 'folder' && choice?.color !== undefined;
	const [page, setPage] = useState<Page>(() => {
		switch (picture?.kind) {
			case 'image':
				return 'image';
			case 'shape':
				return 'shapes';
			case 'symbol':
				return 'symbols';
			case 'letters':
				return 'text';
			case undefined:
				return folderShown ? 'symbols' : 'text';
		}
	});
	const [areaOpen, setAreaOpen] = useState(false);
	// How many times Random chose: a random symbol shows among all of them, so the search starts over.
	const [randoms, setRandoms] = useState(0);
	const id = useId();
	const popup = useRef<HTMLDivElement>(null);
	const tabId = (of: Page): string => `${id}-${of}-tab`;
	const panelId = `${id}-panel`;
	const pageNames: Readonly<Record<Page, string>> = {
		image: messages.imageTab,
		shapes: messages.shapesTab,
		symbols: messages.symbolsTab,
		text: messages.textTab,
	};
	const choosePicture = (next: NavigationIconPicture | undefined): void => {
		onChoose(
			choice?.color === undefined && next === undefined ? null : { ...choice, picture: next },
		);
	};
	const chooseColor = (next: string): void => {
		// A Project has no icon until it has a picture, so a color given first comes with its letters.
		const first = unchosen === 'none' ? ({ kind: 'letters' } as const) : undefined;
		onChoose({ ...choice, color: next, picture: picture ?? first });
	};
	const [hsv, chooseHsv] = useColorHsv(color, chooseColor);
	// Random takes another color by the rules for one nobody named and, on the pages that offer
	// pictures, another picture of that page; on the text page the icon returns to its characters.
	const random = (): void => {
		let next = picture;
		if (page === 'text') {
			if (picture?.kind !== 'letters')
				next = unchosen === 'letters' ? undefined : { kind: 'letters' };
		} else if (page === 'symbols') {
			const symbol = another(
				NAVIGATION_ICON_SYMBOL_IDS,
				picture?.kind === 'symbol' ? picture.symbol : undefined,
			);
			if (symbol !== undefined) next = { kind: 'symbol', symbol };
		} else if (page === 'shapes') {
			const shape = another(
				NAVIGATION_ICON_SHAPES,
				picture?.kind === 'shape' ? picture.shape : undefined,
			);
			if (shape !== undefined) next = { kind: 'shape', shape };
		}
		setRandoms((count) => count + 1);
		onChoose({ color: randomNavigationIconColor(color), picture: next });
	};
	const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const current = PAGES.indexOf(page);
		let next: number;
		switch (event.key) {
			case 'ArrowLeft':
				next = (current + PAGES.length - 1) % PAGES.length;
				break;
			case 'ArrowRight':
				next = (current + 1) % PAGES.length;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = PAGES.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		const nextPage = PAGES[next];
		if (nextPage === undefined) return;
		setPage(nextPage);
		event.currentTarget.querySelector<HTMLElement>(`[id="${tabId(nextPage)}"]`)?.focus();
	};
	let pictures: ReactNode;
	switch (page) {
		case 'image':
			pictures = (
				<NavigationIconImage
					chooseLabel={messages.imageChoose}
					failedLabel={messages.imageFailed}
					picture={picture}
					onChoose={choosePicture}
				/>
			);
			break;
		case 'shapes':
			pictures = (
				<NavigationIconOptions
					chosen={picture?.kind === 'shape' ? picture.shape : null}
					label={messages.shapesTab}
					look='colored'
					options={NAVIGATION_ICON_SHAPES.map((shape, index) => ({
						id: shape,
						name: messages.shapeName(index + 1),
						view: { color, kind: 'shape', shape },
					}))}
					onChoose={(shape) => choosePicture({ kind: 'shape', shape })}
				/>
			);
			break;
		case 'symbols': {
			let chosen = picture?.kind === 'symbol' ? picture.symbol : null;
			if (folderShown) chosen = 'folder';
			pictures = (
				<NavigationIconSymbols
					key={randoms}
					chosen={chosen}
					color={color}
					label={messages.symbolsTab}
					nameOf={messages.symbolName}
					noneLabel={messages.symbolsNone}
					searchLabel={messages.symbolsSearch}
					onChoose={(symbol) => choosePicture({ kind: 'symbol', symbol })}
				/>
			);
			break;
		}
		case 'text':
			pictures = (
				<NavigationIconLetters
					followsName={unchosen === 'letters'}
					label={messages.textLabel}
					ofName={resolveNavigationIcon({
						automaticColor: color,
						choice: undefined,
						fallback: 'letters',
						name,
					})}
					picture={picture}
					typedView={(text) =>
						resolveNavigationIcon({
							automaticColor: color,
							choice: { picture: { kind: 'letters', text } },
							fallback: 'letters',
							name,
						})
					}
					onChoose={choosePicture}
				/>
			);
			break;
	}
	// An image has its own colors, so its page offers neither the color nor Random.
	const colored = page !== 'image';
	return (
		<Popover
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<PopoverContent
				align='start'
				anchor={anchor}
				aria-label={messages.title(name)}
				className={styles['root']}
				data-slot='navigation-icon-picker'
				finalFocus={returnFocus}
				initialFocus={popup}
				ref={popup}
				side='inline-end'
				sideOffset={anchorGap}
			>
				<div className={styles['pages']} role='tablist' onKeyDown={onTabKeyDown}>
					{PAGES.map((each) => (
						<button
							key={each}
							aria-controls={panelId}
							aria-selected={each === page}
							className={styles['page']}
							id={tabId(each)}
							role='tab'
							tabIndex={each === page ? 0 : -1}
							type='button'
							onClick={() => setPage(each)}
						>
							{pageNames[each]}
						</button>
					))}
				</div>
				{colored ? (
					<NavigationIconColorField
						areaOpen={areaOpen}
						color={color}
						hsv={hsv}
						labels={{ color: messages.color, hex: messages.colorHex, hue: messages.colorHue }}
						onAreaOpenChange={setAreaOpen}
						onColor={chooseColor}
						onHsv={chooseHsv}
					/>
				) : null}
				{colored && areaOpen ? (
					<NavigationIconColorArea
						color={color}
						hsv={hsv}
						label={messages.colorArea}
						valueText={messages.colorAreaValue(hsv.saturation, hsv.value)}
						onHsv={chooseHsv}
					/>
				) : null}
				<div
					aria-labelledby={tabId(page)}
					className={styles['pictures']}
					data-area-open={(colored && areaOpen) || undefined}
					data-page={page}
					id={panelId}
					role='tabpanel'
				>
					{pictures}
				</div>
				{colored ? (
					<div className={styles['actions']}>
						<Button size='xs' variant='ghost' onClick={random}>
							{messages.random}
						</Button>
					</div>
				) : null}
			</PopoverContent>
		</Popover>
	);
}
