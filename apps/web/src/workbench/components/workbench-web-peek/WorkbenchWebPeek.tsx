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
	readonly view: WorkbenchWebPeekView;
}

interface PeekButton {
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly label: string;
	readonly run: () => void;
	readonly shortcut?: string | undefined;
}

type PeekMove = WorkbenchWebPeekMoveInput['to'];

/** Where a floating window stands, as shares of the layer the floating windows lie in. */
type PeekPlace = Extract<WorkbenchWebPeekMoveInput, { readonly place: unknown }>['place'];

/** The Peek's moves, in the order its bar shows them. */
const MOVES: readonly {
	readonly icon: ProductIconName;
	readonly label: MessageDescriptor;
	readonly to: PeekMove;
}[] = [
	{ icon: 'open-in-window', label: webPageMessages.peekFloat, to: 'float' },
	{ icon: 'picture-in-picture', label: webPageMessages.peekShrink, to: 'pip' },
	{ icon: 'panels', label: webPageMessages.peekBeside, to: 'beside' },
	{ icon: 'tabs', label: webPageMessages.peekNewTab, to: 'new-tab' },
];

function share(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** Where `frame` stands in `area`, which a floating window made of its page takes. */
function placeIn(area: Element, frame: Element): PeekPlace | null {
	const outer = area.getBoundingClientRect();
	const inner = frame.getBoundingClientRect();
	if (outer.width < 1 || outer.height < 1) return null;
	return {
		height: share(inner.height / outer.height),
		left: share((inner.left - outer.left) / outer.width),
		top: share((inner.top - outer.top) / outer.height),
		width: share(inner.width / outer.width),
	};
}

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
 * The window's Peek, as Arc's: a page over the middle of the layout, about four fifths of it, which
 * dims beneath. Its address bar is a page's, with the Peek's own buttons at its end: Float Page and
 * Float and Shrink, which leave the page where it stands, Move to Panel Beside, Open in New Tab, then
 * `⋯` and Close. A press outside it closes it and still does what it pressed, except on the dimmed
 * layout, which only closes it, and where the page asks before it is left, when the press only asks;
 * `Esc` closes it from its own controls, not from the page, which keeps `Esc` for itself. The page
 * waits for Desktop to name it, which takes a moment.
 */
export function WorkbenchWebPeek({
	closeShortcut,
	host,
	view,
}: WorkbenchWebPeekProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { dismiss, peek, rememberFocus, shown } = view;
	const [root, setRoot] = React.useState<HTMLDivElement | null>(null);
	const [frame, setFrame] = React.useState<HTMLElement | null>(null);
	const visible = shown !== null && shown.phase !== 'moved';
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

	if (shown === null || !visible) return null;
	const { contentId } = shown;
	const ready = shown.phase === 'shown' && contentId !== null;
	const move = (to: PeekMove): void => {
		if (to === 'beside' || to === 'new-tab') {
			view.move({ to });
			return;
		}
		const place = root === null || frame === null ? null : placeIn(root, frame);
		if (place !== null) view.move({ place, to });
	};
	const buttons = view.movable
		? MOVES.map(({ icon, label, to }) =>
				peekButton(to, {
					disabled: !ready,
					icon,
					label: intl.formatMessage(label),
					run: () => move(to),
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
		<div className={styles['root']} data-slot='workbench-web-peek-layer' ref={setRoot}>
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
				ref={setFrame}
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
						onClose={() => view.close('button')}
						onFocused={use}
					/>
				)}
			</section>
		</div>
	);
}
