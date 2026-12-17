import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../types/workbench-action-menu';
import type {
	WorkbenchWebPageHost,
	WorkbenchWebPagePicked,
} from '../../../../types/workbench-web-pages';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WebPagePick.module.css';

interface WebPagePickProps {
	readonly contentId: string;
	/** Whether the page shows itself, which a pick needs, rather than its card or a popup over it. */
	readonly enabled: boolean;
	readonly host: WorkbenchWebPageHost;
	/** Whether the person picks an element of the page now. */
	readonly picking: boolean;
	/** Whether the Panel shows its Tab, which a Tab being replaced does not. */
	readonly shown: boolean;
}

/** What had the keyboard where nothing of the window does, as while a page has it: null, the page. */
function focusedElement(): HTMLElement | null {
	const active = document.activeElement;
	return active instanceof HTMLElement && active !== document.body ? active : null;
}

/**
 * The address bar's Pick Element, offered while the shown Workspace has an Agent: a press has the
 * person pick an element of the page, where Desktop highlights what the pointer or `Tab` reaches, and
 * a second press or `Esc` ends the pick. A picked element opens Send to under the button, which lists
 * the Workspace's Agents, the ones used last first, those not waiting at their input unavailable with
 * their state, then Copy Reference Only. A reference sent gives the Agent's terminal the keyboard;
 * a pick or menu that ends otherwise gives it back to where it was before the pick, unless a press
 * placed it elsewhere meanwhile.
 */
export function WebPagePick({
	contentId,
	enabled,
	host,
	picking,
	shown,
}: WebPagePickProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { pages, references } = host;
	const agents = React.useSyncExternalStore(
		references.subscribe,
		references.agents,
		references.agents,
	);
	const button = React.useRef<HTMLButtonElement>(null);
	/** What had the keyboard when the pointer pressed the button, before the button took it. */
	const pressedFrom = React.useRef<HTMLElement | null>(null);
	/** Where the keyboard goes back to once a pick ends without a reference sent: null, the page. */
	const returnTo = React.useRef<HTMLElement | null>(null);
	/** What the chosen row does once the menu has let go of the keyboard. */
	const chosen = React.useRef<(() => void) | null>(null);
	/** The element picked, whose menu shows; null while none does. */
	const [picked, setPicked] = React.useState<WorkbenchWebPagePicked | null>(null);

	const giveBack = useMemoizedFn(() => {
		const element = returnTo.current;
		returnTo.current = null;
		if (element?.isConnected === true) {
			pages.focusWindow();
			element.focus({ preventScroll: true });
		} else {
			pages.focus(contentId);
		}
	});
	/** Gives the keyboard back unless something of the window took it since, as a press there does. */
	const giveBackUnlessPlaced = useMemoizedFn(() => {
		const active = focusedElement();
		if (active === null || active === button.current) giveBack();
		else returnTo.current = null;
	});
	React.useEffect(() => {
		if (!shown) return undefined;
		return pages.listen((event) => {
			if (event.kind !== 'pick-ended' || event.contentId !== contentId) return;
			if (event.picked === null) {
				giveBackUnlessPlaced();
				return;
			}
			// The menu takes the keyboard from the page.
			pages.focusWindow();
			setPicked(event.picked);
		});
	}, [contentId, giveBackUnlessPlaced, pages, shown]);

	const finalFocus = useMemoizedFn((): false => {
		const run = chosen.current;
		chosen.current = null;
		if (run !== null) {
			run();
			return false;
		}
		// `Esc`, or a press outside, which has placed the keyboard already unless it was on nothing.
		const active = focusedElement();
		if (active === null || active.closest('[role="menu"]') !== null) giveBack();
		else returnTo.current = null;
		return false;
	});
	const choose = (run: (element: WorkbenchWebPagePicked) => void): void => {
		const element = picked;
		if (element !== null) chosen.current = () => run(element);
	};
	const sendRows = agents.map(
		(agent): WorkbenchActionMenuCommand => ({
			detail: agent.ready ? undefined : agent.status.status,
			disabled: !agent.ready,
			icon: 'agent',
			id: agent.presentationId,
			kind: 'command',
			label: agent.label,
			leadingMark: (
				<span className={styles['glyph']}>
					<AgentStateGlyph status={agent.status} />
				</span>
			),
			onSelect: () =>
				choose((element) => {
					void references.send(contentId, element, agent).then((sent) => {
						if (sent) returnTo.current = null;
						else giveBackUnlessPlaced();
					});
				}),
		}),
	);
	const copyRow: WorkbenchActionMenuCommand = {
		icon: 'copy',
		id: 'copy',
		kind: 'command',
		label: intl.formatMessage(webPageMessages.referenceCopyOnly),
		onSelect: () =>
			choose((element) => {
				// The window has the keyboard while it copies, which the clipboard needs.
				references.copy(contentId, element);
				giveBack();
			}),
	};
	const entries: readonly WorkbenchActionMenuEntry[] =
		sendRows.length === 0
			? [copyRow]
			: [
					{
						commands: sendRows,
						id: 'agents',
						kind: 'group',
						label: intl.formatMessage(webPageMessages.referenceSendTo),
					},
					{ id: 'agents-separator', kind: 'separator' },
					copyRow,
				];

	// The button stays while a pick or its menu outlasts the last Agent, which its menu stands by.
	if (agents.length === 0 && !picking && picked === null) return null;
	const label = intl.formatMessage(webPageMessages.pick);
	return (
		<>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={label}
							aria-pressed={picking}
							className={styles['pick']}
							disabled={!enabled && !picking}
							ref={button}
							size='icon-xs'
							variant='ghost'
							onClick={(event) => {
								if (picking) {
									pages.cancelPick(contentId);
									return;
								}
								// A key's click, which has no detail, leaves the keyboard on the button to come back to.
								returnTo.current = event.detail === 0 ? button.current : pressedFrom.current;
								pages.pick(contentId);
							}}
							onPointerDown={() => {
								pressedFrom.current = focusedElement();
							}}
						/>
					}
				>
					<ProductIcon name='inspect' />
				</TooltipTrigger>
				{/* Above the bar, since what covers the page makes it a still. */}
				<TooltipContent side='top'>{label}</TooltipContent>
			</Tooltip>
			<DropdownMenu
				open={shown && picked !== null}
				onOpenChange={(open) => {
					if (!open) setPicked(null);
				}}
			>
				<WorkbenchActionDropdownMenuContent
					anchor={button}
					entries={entries}
					finalFocus={finalFocus}
					highlightFirst
				/>
			</DropdownMenu>
		</>
	);
}
