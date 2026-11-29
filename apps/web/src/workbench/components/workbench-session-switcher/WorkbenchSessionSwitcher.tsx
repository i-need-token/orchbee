import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	MenuSearch,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import type { WorkbenchSessionSwitcherView } from '../../hooks/useWorkbenchSessionSwitcher';
import { matchingSessions } from '../../model/workbench-session-rows';
import { SessionSwitcherRow } from './components/session-switcher-row/SessionSwitcherRow';
import styles from './WorkbenchSessionSwitcher.module.css';

interface WorkbenchSessionSwitcherProps {
	readonly switcher: WorkbenchSessionSwitcherView;
	/** Touch sizes: as tall as the sidebar button's target beside it. */
	readonly touch?: boolean | undefined;
}

/**
 * The button naming the Session this window shows, after the sidebar button, and its menu: every
 * Session of this computer under a search field, then New Session…. A row's press shows its Session
 * here; its ⋯, a right-click or → opens what can be done to it.
 */
export function WorkbenchSessionSwitcher({
	switcher,
	touch = false,
}: WorkbenchSessionSwitcherProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [query, setQuery] = useState('');
	// The row whose actions are open, by its Session's name.
	const [actionsOpen, setActionsOpen] = useState<string | null>(null);
	// The label the tooltip measured as it last opened, and whether it showed shortened. A rename that
	// lands while the tooltip shows leaves that measurement describing another label, so it is unused.
	const [measured, setMeasured] = useState<{
		readonly label: string;
		readonly cut: boolean;
	} | null>(null);
	const name = useRef<HTMLSpanElement>(null);
	const label = switcher.current?.label ?? '';
	const nameCut = measured !== null && measured.label === label && measured.cut;
	const rows = matchingSessions(switcher.rows, (row) => row.label, query);
	return (
		<Tooltip
			onOpenChange={(open) => {
				const shown = name.current;
				if (open && shown !== null) {
					setMeasured({ label, cut: shown.scrollWidth > shown.clientWidth });
				}
			}}
		>
			<DropdownMenu
				open={switcher.menuOpen}
				onOpenChange={(open) => {
					// Each opening starts unfiltered, with no row's actions open.
					if (!open) {
						setQuery('');
						setActionsOpen(null);
					}
					switcher.setMenuOpen(open);
				}}
			>
				<DropdownMenuTrigger
					render={
						<TooltipTrigger
							render={
								<Button
									aria-label={intl.formatMessage(sessionSwitcherMessages.triggerName, {
										session: label,
									})}
									className={styles['trigger']}
									data-slot='workbench-session-switcher'
									data-touch={touch || undefined}
									ref={switcher.triggerReference}
									size='sm'
									variant='ghost'
								/>
							}
						/>
					}
				>
					<span className={styles['name']} ref={name}>
						{label}
					</span>
					<ProductIcon name='chevron-down' size='disclosure' />
				</DropdownMenuTrigger>
				<DropdownMenuContent align='start'>
					<MenuSearch
						emptyLabel={
							rows.length === 0 ? intl.formatMessage(sessionSwitcherMessages.noMatch) : undefined
						}
						label={intl.formatMessage(sessionSwitcherMessages.search)}
						query={query}
						onQueryChange={(next) => {
							setQuery(next);
							setActionsOpen(null);
						}}
					>
						{rows.map((row) => (
							<SessionSwitcherRow
								key={row.name}
								actionsOpen={actionsOpen === row.name}
								row={row}
								onActionsOpenChange={(open) => {
									if (open) setActionsOpen(row.name);
									else setActionsOpen((shown) => (shown === row.name ? null : shown));
								}}
								onDialog={(kind) => switcher.openDialog(kind, row.name)}
								onSwitch={() => switcher.switchTo(row.name)}
							/>
						))}
					</MenuSearch>
					<DropdownMenuSeparator />
					<DropdownMenuItem onClick={() => switcher.openDialog('new')}>
						<ProductIcon name='add' size='menu-leading' />
						{intl.formatMessage(sessionSwitcherMessages.new)}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{/* A shortened name shows whole above what the button does. */}
			<TooltipContent align='start' side='bottom'>
				{nameCut ? (
					<span className={styles['tooltipLines']}>
						<span>{label}</span>
						<span>{intl.formatMessage(sessionSwitcherMessages.trigger)}</span>
					</span>
				) : (
					intl.formatMessage(sessionSwitcherMessages.trigger)
				)}
			</TooltipContent>
		</Tooltip>
	);
}
