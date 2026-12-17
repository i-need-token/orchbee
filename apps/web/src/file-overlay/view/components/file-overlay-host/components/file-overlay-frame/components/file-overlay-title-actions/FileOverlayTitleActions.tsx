import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { FileOverlayTitleMenuEntry } from '../../../../../../file-overlay-contract';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostShortcutLabels,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameStore } from '../../contexts/file-overlay-frame-store';
import { FileOverlayTitleMenu } from './components/file-overlay-title-menu/FileOverlayTitleMenu';
import { FileOverlayViewSwitch } from './components/file-overlay-view-switch/FileOverlayViewSwitch';
import styles from './FileOverlayTitleActions.module.css';
import { keepOverlayKeys } from '../../utils/overlay-keys';

/**
 * The end of the tab row. As VS Code's editor title, it has the active tab's title actions that VS
 * Code shows as buttons, those its content adds first, then More Actions with the rest. Between them
 * stands the choice of a file's preview or code, which the buttons that come and go with either leave
 * in its place. Past a divider come the overlay's own, as VS Code's modal editor ends with them: Expand,
 * or Restore while the tier is full, then Close, which closes every tab.
 */
export function FileOverlayTitleActions(): ReactNode {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const shortcutLabels = useFileOverlayHostShortcutLabels();
	const full = useFileOverlayHostStore((state) => state.mode.tier === 'full');
	// Any change to the tabs can change which of the Actions are offered.
	const tabs = useFileOverlayHostStore((state) => state.tabs);
	const actions = tabs.activeId === null ? null : commands.titleActions(tabs.activeId);
	const contentButtons = useFileOverlayFrameStore((state) => state.contentButtons);
	const contentMenus = useFileOverlayFrameStore((state) => state.contentMenus);
	const views = useFileOverlayFrameStore((state) => state.contentViews);
	const buttons = [
		...contentButtons.flatMap((added) => added.buttons),
		...(actions?.buttons ?? []),
	];
	// A button that takes another's place, as Expand All Diffs takes Collapse All Diffs', is the same
	// element, so it keeps the keys, as VS Code's toolbar gives them back to the same place.
	const places: ReactNode[] = [];
	for (const [place, button] of buttons.entries()) {
		places.push(
			<TitleActionButton
				disabled={button.disabled}
				icon={button.icon}
				key={place}
				label={button.label}
				pressed={button.checked}
				shortcut={button.shortcut}
				onPress={button.run}
			/>,
		);
		if (button.menu !== undefined) {
			const { entries, label } = button.menu;
			places.push(
				<FileOverlayTitleMenu
					entries={entries}
					icon='chevron-down'
					key={`${String(place)}-menu`}
					kind='dropdown'
					label={label}
				/>,
			);
		}
	}
	const moreActions = useMemoizedFn((): readonly FileOverlayTitleMenuEntry[] =>
		titleMenuGroups([
			...contentMenus.map(({ items }) => items()),
			tabs.activeId === null ? [] : commands.titleActions(tabs.activeId).more,
		]),
	);
	const offersMore = actions !== null && (actions.more.length > 0 || contentMenus.length > 0);
	return (
		<div className={styles['root']} data-slot='file-overlay-title-actions'>
			<div className={styles['tabActions']}>
				{places}
				{views === null ? null : (
					<FileOverlayViewSwitch shown={views.shown} onToggle={views.toggle} />
				)}
				{offersMore ? (
					<FileOverlayTitleMenu
						entries={moreActions}
						icon='ellipsis'
						kind='more-actions'
						label={intl.formatMessage(fileOverlayMessages.moreActions)}
					/>
				) : null}
			</div>
			<div className={styles['overlayActions']}>
				<TitleActionButton
					icon={full ? 'screen-normal' : 'screen-full'}
					label={intl.formatMessage(
						full ? fileOverlayMessages.restore : fileOverlayMessages.expand,
					)}
					shortcut={shortcutLabels.toggleFull}
					slot='file-overlay-toggle-full'
					onPress={commands.toggleFull}
				/>
				<TitleActionButton
					icon='close'
					label={intl.formatMessage(fileOverlayMessages.closeOverlay)}
					shortcut={shortcutLabels.closeOverlay}
					slot='file-overlay-close'
					onPress={commands.closeOverlay}
				/>
			</div>
		</div>
	);
}

interface TitleActionButtonProps {
	readonly disabled?: boolean | undefined;
	readonly icon: ProductIconName;
	readonly label: string;
	/** Whether a button that toggles is on; absent for one that does not. */
	readonly pressed?: boolean | undefined;
	readonly shortcut: string | undefined;
	readonly slot?: string | undefined;
	readonly onPress: () => void;
}

/** Groups of a title menu's rows, with VS Code's line between each two. */
function titleMenuGroups(
	groups: readonly (readonly FileOverlayTitleMenuEntry[])[],
): readonly FileOverlayTitleMenuEntry[] {
	return groups
		.filter((group) => group.length > 0)
		.flatMap((group, index): readonly FileOverlayTitleMenuEntry[] =>
			index === 0
				? group
				: [{ id: `group-separator-${String(index)}`, kind: 'separator' }, ...group],
		);
}

/** A title action's icon button, whose tooltip names it with the keys that run it. */
function TitleActionButton({
	disabled,
	icon,
	label,
	pressed,
	shortcut,
	slot,
	onPress,
}: TitleActionButtonProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						aria-pressed={pressed}
						className={styles['action']}
						data-slot={slot}
						disabled={disabled}
						size='icon-sm'
						variant='ghost'
						onClick={onPress}
						onMouseDown={keepOverlayKeys}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent align='end' side='bottom'>
				{label}
				{shortcut === undefined ? null : <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
