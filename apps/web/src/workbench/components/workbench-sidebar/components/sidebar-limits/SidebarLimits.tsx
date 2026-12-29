import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	ContextMenu,
	ContextMenuTrigger,
	Popover,
	PopoverContent,
	PopoverTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { ListHoverTarget } from '../../../../../list-hover';
import type { WorkbenchActionContextMenuEntry } from '../../../../types/workbench-action-menu';
import type { WorkbenchLimitsView } from '../../../../types/workbench-limits';
import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
} from '../../../../types/workbench-other-machines';
import { ignorePortaledMenuRequest } from '../../../../utils/ignorePortaledMenuRequest';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import { LimitMeter } from '../../../limit-meter/LimitMeter';
import { isLimitScarce } from '../../../limit-meter/utils/isLimitScarce';
import { WorkbenchActionContextMenuContent } from '../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { useNow } from '../../../workbench-usage-page/hooks/useNow';
import { minuteOnClock } from '../../../workbench-usage-page/model/usage-clock';
import { formatShare } from '../../../workbench-usage-page/utils/usage-format';
import { AccountLimits } from './components/account-limits/AccountLimits';
import { LimitLegend } from './components/limit-legend/LimitLegend';
import {
	chooseLimitAccount,
	limitAccounts,
	shownLimitAccounts,
	type LimitAccount,
} from './model/limit-accounts';
import { accountName, limitsInWords, shortLength } from './utils/limit-words';
import styles from './SidebarLimits.module.css';

interface SidebarLimitsProps {
	readonly machineMarks: WorkbenchMachineMarks | null;
	/** The menu of the Sidebar as a whole, which also has it show no limits at all. */
	readonly menu: readonly WorkbenchActionContextMenuEntry[];
	readonly view: WorkbenchLimitsView;
}

/** The computer the Session runs on, which goes without its name. */
const HERE = 'local';

/** A row the section shows a card beside. */
interface LimitsTarget extends ListHoverTarget {
	readonly key: string;
}

function rowAt(list: HTMLElement, node: EventTarget | null): LimitsTarget | null {
	const element = node instanceof Element ? node.closest('[data-limits-account]') : null;
	const key = element?.getAttribute('data-limits-account');
	if (!element || !key || !list.contains(element)) return null;
	return { element, key, kind: 'card' };
}

/**
 * How far the list of all accounts stands from the section, which ends short of the Sidebar's edge, so
 * that it opens where the rows' cards do, in pixels.
 */
const LIST_OFFSET = 12;

/** While the list of all accounts is open, no row shows a card over it. */
function noRow(): null {
	return null;
}

/**
 * How much of their plans the person's accounts have used, at the Sidebar's foot: a row for each, with
 * the short allowance over the long one and a mark where the time of each has come to. The pointer
 * brings a row's card, with everything its account may use; a press opens those of all accounts, where
 * the person has the Sidebar show and hide them, and has an Agent say what nobody was told yet.
 */
export function SidebarLimits({ machineMarks, menu, view }: SidebarLimitsProps): React.ReactNode {
	const { choice, limits, onChoose, onOpenUsage } = view;
	const intl = useOrchbeeIntl();
	const listReference = React.useRef<HTMLDivElement>(null);
	const gradientPrefix = React.useId();
	const [open, setOpen] = React.useState(false);
	const { asked, machines } = React.useSyncExternalStore(limits.subscribe, limits.getSnapshot);
	const time = useNow(true);
	const now = minuteOnClock(time);
	const accounts = React.useMemo(() => limitAccounts(machines, time), [machines, time]);
	const shown = shownLimitAccounts(accounts, choice);
	const more = accounts.length - shown.length;
	if (accounts.length === 0 || choice.off) return null;
	const markOf = ({ machine }: LimitAccount): WorkbenchMachineMark | undefined =>
		machine === HERE ? undefined : machineMarks?.machines[machine];
	const card = (account: LimitAccount): React.ReactNode => (
		<AccountLimits
			account={account}
			asking={account.keys.map((key) => asked.get(key)).find((state) => state !== undefined)}
			machineMark={markOf(account)}
			now={now}
			shown={shown.includes(account)}
			onAsk={
				account.asks === null
					? undefined
					: () => {
							if (account.asks !== null) limits.ask(account.asks.machine, account.asks.account);
						}
			}
			onShow={() => onChoose(chooseLimitAccount(accounts, choice, account))}
		/>
	);
	const row = (account: LimitAccount): React.ReactNode => {
		const windows = account.parts[0]?.windows ?? [];
		const [mark, name] = [markOf(account), accountName(account, accounts)];
		return (
			<PopoverTrigger
				key={account.keys[0]}
				render={
					<button
						aria-label={limitsInWords(intl, account)}
						className={styles['row']}
						data-limits-account={account.keys[0]}
						data-windows={windows.length}
						type='button'
					/>
				}
			>
				<span className={styles['who']}>
					<span className={styles['mark']}>
						<AgentProviderIcon
							agents={[account.agent]}
							gradientPrefix={`${gradientPrefix}-${account.agent}`}
						/>
					</span>
					{name === '' ? null : <span className={styles['name']}>{name}</span>}
					{mark === undefined ? null : <WorkbenchMachineMarkText folds mark={mark} />}
				</span>
				{windows.map((window) => (
					<React.Fragment key={String(window.minutes)}>
						<span className={styles['length']}>{shortLength(window.minutes)}</span>
						<LimitMeter now={now} size='small' window={window} />
						<span
							className={styles['share']}
							data-scarce={isLimitScarce(window.used) ? '' : undefined}
						>
							{formatShare(intl, window.used)}
						</span>
					</React.Fragment>
				))}
			</PopoverTrigger>
		);
	};
	return (
		<Popover
			open={open}
			onOpenChange={(opens) => {
				setOpen(opens);
				if (opens) limits.look();
			}}
		>
			<ContextMenu>
				<ContextMenuTrigger
					render={
						<div
							ref={listReference}
							aria-label={intl.formatMessage(usagePageMessages.quota)}
							className={styles['root']}
							data-slot='workbench-sidebar-limits'
							role='group'
						/>
					}
					onContextMenu={ignorePortaledMenuRequest}
					onTouchStart={ignorePortaledMenuRequest}
				>
					{shown.map(row)}
					{more === 0 ? null : (
						<PopoverTrigger render={<button className={styles['more']} type='button' />}>
							<ProductIcon name='ellipsis' />
							{intl.formatMessage(
								shown.length === 0
									? workbenchMessages.sidebarLimitsAll
									: workbenchMessages.sidebarLimitsMore,
								{ count: more },
							)}
						</PopoverTrigger>
					)}
				</ContextMenuTrigger>
				<WorkbenchActionContextMenuContent entries={menu} />
			</ContextMenu>
			<PopoverContent
				align='end'
				anchor={listReference}
				aria-label={intl.formatMessage(usagePageMessages.quota)}
				className={styles['all']}
				data-slot='workbench-limits'
				side='right'
				sideOffset={LIST_OFFSET}
			>
				<div className={styles['accounts']}>
					{accounts.map((account) => (
						<React.Fragment key={account.keys[0]}>{card(account)}</React.Fragment>
					))}
				</div>
				<div className={styles['foot']}>
					<LimitLegend />
					<button
						className={styles['door']}
						type='button'
						onClick={() => {
							setOpen(false);
							onOpenUsage();
						}}
					>
						{intl.formatMessage(workbenchMessages.sidebarLimitsOpenUsage)}
						<ProductIcon name='chevron-right' />
					</button>
				</div>
			</PopoverContent>
			<SidebarHoverCard
				cardOf={({ key }) => {
					const account = accounts.find(({ keys }) => keys[0] === key);
					return account === undefined ? null : (
						<div className={styles['card']}>
							{card(account)}
							<LimitLegend />
						</div>
					);
				}}
				column='[data-slot="workbench-sidebar"]'
				listReference={listReference}
				targetAt={open ? noRow : rowAt}
			/>
		</Popover>
	);
}
