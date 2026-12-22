import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages, type MessageDescriptor } from '@orchbee/i18n';
import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	ViewProgress,
	type ProductIconName,
} from '@orchbee/ui/components';
import * as React from 'react';

import { useFloatingFrameCoverBox, type FloatingFramePipPlace } from '../../../floating-frame';
import type { WorkbenchWebPeekMoveInput } from '../../actions/workbench-action-ids';
import type { WorkbenchWebPageHost } from '../../types/workbench-web-pages';
import type { WorkbenchWebPeekView } from '../../web-pages/useWorkbenchWebPeek';
import { WorkbenchPanelPage } from '../workbench-panel-page/WorkbenchPanelPage';
import { swallowPress } from './utils/swallowPress';
import styles from './WorkbenchWebPeek.module.css';

interface WorkbenchWebPeekProps {
	/** The label of the close key, which closes the Peek first wherever the keys are. */
	readonly closeShortcut: string | undefined;
	readonly host: WorkbenchWebPageHost;
	/** What decides the place it lies over, which is the floating window's. */
	readonly place: Pick<FloatingFramePipPlace, 'fileBarPosition' | 'regions'>;
	readonly view: WorkbenchWebPeekView;
}

interface PeekButton {
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly label: string;
	readonly run: () => void;
	readonly shortcut?: string | undefined;
}

/** The Peek's moves, in the order its bar shows them. */
const MOVES: readonly {
	readonly icon: ProductIconName;
	readonly label: MessageDescriptor;
	readonly to: Exclude<WorkbenchWebPeekMoveInput['to'], 'place'>;
}[] = [
	{ icon: 'open-in-window', label: webPageMessages.peekFloat, to: 'float' },
	{ icon: 'panels', label: webPageMessages.peekBeside, to: 'beside' },
	{ icon: 'tabs', label: webPageMessages.peekNewTab, to: 'new-tab' },
];

/** One of the Peek's buttons, named by a tooltip above the bar, since what covers the page stills it. */
function peekButton(
	key: string,
	{ disabled, icon, label, run, shortcut }: PeekButton,
): React.ReactElement {
	return (
		<Tooltip key={key}>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['command']}
						disabled={disabled}
						size='icon-xs'
						variant='ghost'
						onClick={run}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent side='top'>
				{label}
				{shortcut === undefined ? null : <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * The window's Peek, as Arc's: a page over the layout, as large as the floating window's frame and
 * above it, with the layout dimmed beneath. It is the page of the moment and has no Tabs. Its address
 * bar is a page's, with the Peek's own buttons at its end, which keep the page: Move to Floating
 * Window, Move to Panel Beside, Open in New Tab, then `⋯` and Close. The grip at the bar's start drags
 * the page into the layout, where a Tab row, a Panel or the floating window takes it, and the Peek
 * steps aside meanwhile. A press outside it closes it and
 * still does what it pressed, except on the dimmed layout, which only closes it, and where the page
 * asks before it is left, when the press only asks; `Esc` closes it from its own controls, not from
 * the page, which keeps `Esc` for itself. The page waits for Desktop to name it, which takes a moment.
 */
export function WorkbenchWebPeek({
	closeShortcut,
	host,
	place,
	view,
}: WorkbenchWebPeekProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { dismiss, peek, rememberFocus, shown } = view;
	const [root, setRoot] = React.useState<HTMLDivElement | null>(null);
	const visible = shown !== null && shown.phase !== 'moved';
	const cover = useFloatingFrameCoverBox(place, visible);
	/** A press in the Peek makes it the person's, and keeps where the keyboard was to give it back. */
	const use = useMemoizedFn(() => {
		rememberFocus();
		peek?.use();
	});
	// A press anywhere else in the application closes the Peek and still does what it pressed; a
	// menu, a dialog or a tooltip beside the application is not outside it, nor is an offer about its
	// page on the status line.
	React.useEffect(() => {
		if (!visible || root === null) return undefined;
		const document = root.ownerDocument;
		let application: Element = root;
		while (application.parentElement !== null && application.parentElement !== document.body) {
			application = application.parentElement;
		}
		const onPointerDown = (event: PointerEvent): void => {
			const { target } = event;
			if (!(target instanceof Element) || root.contains(target) || !application.contains(target)) {
				return;
			}
			const offer = target.closest<HTMLElement>('[data-slot="workbench-status-offer"]');
			const about = offer?.dataset['contentId'];
			if (about !== undefined && about === peek?.getSnapshot()?.contentId) return;
			if (!dismiss()) swallowPress(event, window);
		};
		document.addEventListener('pointerdown', onPointerDown, true);
		return () => document.removeEventListener('pointerdown', onPointerDown, true);
	}, [dismiss, peek, root, visible]);

	if (shown === null || !visible || cover === null) return null;
	const { contentId } = shown;
	const ready = shown.phase === 'shown' && contentId !== null;
	const buttons = view.movable
		? MOVES.map(({ icon, label, to }) =>
				peekButton(to, {
					disabled: !ready,
					icon,
					label: intl.formatMessage(label),
					run: () => view.move({ to }),
				}),
			)
		: null;
	const close = peekButton('close', {
		disabled: false,
		icon: 'close',
		label: intl.formatMessage(webPageMessages.peekClose),
		run: () => view.close('button'),
		shortcut: closeShortcut,
	});
	// The buttons move the page from the keyboard, so the grip is the pointer's alone.
	const grip =
		view.grip === undefined ? null : (
			<Tooltip disabled={view.aside}>
				<TooltipTrigger
					render={
						<span
							aria-hidden='true'
							className={styles['grip']}
							data-slot='workbench-web-peek-grip'
							onClick={view.grip.onClick}
							onMouseDown={view.grip.onMouseDown}
							onPointerDown={view.grip.onPointerDown}
						/>
					}
				>
					<ProductIcon name='gripper' />
				</TooltipTrigger>
				<TooltipContent side='top'>{intl.formatMessage(webPageMessages.peekDrag)}</TooltipContent>
			</Tooltip>
		);
	const onKeyDown = (event: React.KeyboardEvent<HTMLElement>): void => {
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (!plain || event.key !== 'Escape' || event.defaultPrevented) return;
		if (event.nativeEvent.isComposing) return;
		// A menu of the bar closes on its own `Esc`, which is not the Peek's.
		if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
		event.preventDefault();
		view.close('keyboard');
	};
	return (
		<div
			className={styles['root']}
			data-aside={view.aside || undefined}
			data-slot='workbench-web-peek-layer'
			data-workbench-focus-region='terminal'
			ref={setRoot}
			style={{
				'--ob-comp-floating-frame-cover-block-size': `${cover.height}px`,
				'--ob-comp-floating-frame-cover-block-start': `${cover.top}px`,
				'--ob-comp-floating-frame-cover-inline-size': `${cover.width}px`,
				'--ob-comp-floating-frame-cover-inline-start': `${cover.left}px`,
			}}
		>
			{/* A press on the dimmed layout only closes the Peek: it reaches nothing beneath. */}
			<div
				aria-hidden='true'
				className={styles['scrim']}
				data-slot='workbench-web-peek-scrim'
				onPointerDown={(event) => {
					event.preventDefault();
					view.close('pointer');
				}}
			/>
			<section
				aria-label={intl.formatMessage(webPageMessages.peek)}
				className={styles['frame']}
				data-slot='workbench-web-peek'
				onKeyDown={onKeyDown}
				onPointerDownCapture={use}
			>
				{contentId === null ? (
					<div className={styles['opening']}>
						<div className={styles['openingBar']}>{close}</div>
						<ViewProgress label={intl.formatMessage(webPageMessages.loading)} />
					</div>
				) : (
					<WorkbenchPanelPage
						autoFocus={shown.by === 'person'}
						buttons={buttons}
						content={{
							contentId,
							machine: shown.request.machine,
							title: '',
							url: shown.request.url,
						}}
						covered={false}
						end={close}
						host={host}
						machineMenu={undefined}
						mark={view.mark}
						profile={undefined}
						shown
						start={grip}
						onClose={() => view.close('button')}
						onFocused={use}
					/>
				)}
			</section>
		</div>
	);
}
