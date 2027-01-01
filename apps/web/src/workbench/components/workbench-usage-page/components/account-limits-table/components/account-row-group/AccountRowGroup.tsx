import { type IntlShape, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../../../agent-provider-icon';
import type { LimitsAsking } from '../../../../../../types/workbench-limits';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { formatWorkbenchAgentProvider } from '../../../../../../utils/workbench-agent-names';
import { CutName } from '../../../../../cut-name/CutName';
import { LimitMeter } from '../../../../../limit-meter/LimitMeter';
import { LimitRefresh } from '../../../../../limit-refresh/LimitRefresh';
import { limitsAge, limitsRefusal, planName } from '../../../../../limit-refresh/utils/limit-words';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { AccountLine } from '../../../../model/account-lines';
import type { UsageAccount, UsageWindow } from '../../../../model/usageAccounts';
import { formatAllowance, formatReset } from '../../../../utils/time-format';
import { formatShare } from '../../../../utils/usage-format';
import type { AccountCycle } from '../../types/account-cycle';
import styles from './AccountRowGroup.module.css';

interface AccountRowGroupProps {
	/** Whether its Agent has no other account in the table, and so is name enough for it. */
	readonly alone: boolean;
	/** What became of the last press on refresh. */
	readonly asking: LimitsAsking | undefined;
	readonly line: AccountLine;
	/** Names the machine it is on; null where it goes without. */
	readonly mark: WorkbenchMachineMark | null;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The cycle that the page shows. */
	readonly shown: AccountCycle | null;
	/** Has its Agent say once what it may still use; absent where it cannot. */
	readonly onAsk: (() => void) | undefined;
	readonly onShow: (cycle: AccountCycle) => void;
}

/** What an account may still use in one of the page's cycles. */
interface Allowed {
	readonly cycle: AccountCycle;
	/** The models it is for, when it is not for all. */
	readonly models: string | null;
	readonly window: UsageWindow;
}

/** Stands where nothing is known. */
const NOTHING = '–';

/** What `parts` hold: of each its shorter window before the longer one. */
function allowances(parts: readonly UsageAccount[]): readonly Allowed[] {
	return parts.flatMap(({ key: account, long, models, short }) => [
		...(short === null
			? []
			: [{ cycle: { account, window: 'short' as const }, models, window: short }]),
		...(long === null
			? []
			: [{ cycle: { account, window: 'long' as const }, models, window: long }]),
	]);
}

/**
 * One account in the page's table of limits, with a line for each. The first one says whose it is and
 * by what plan, with a refresh that waits for the pointer once there is something to see. Every limit
 * names its length, since accounts have different ones, and a press on it shows what was used in its
 * time.
 */
export function AccountRowGroup({
	alone,
	asking,
	line,
	mark,
	now,
	onAsk,
	onShow,
	shown,
}: AccountRowGroupProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const gradientPrefix = React.useId();
	const { agent, name, parts, plan, told } = line;
	const product = formatWorkbenchAgentProvider(intl, agent);
	const refusal = limitsRefusal(intl, line, asking);
	const age = limitsAge(intl, told, now);
	const allowed = allowances(parts);
	const [first, ...others] = allowed;
	const about =
		allowed.length === 0 ? untoldWords(intl, product, asking, refusal) : planName(plan ?? '');
	const words = [
		...(alone ? [] : [product]),
		alone ? product : name,
		mark?.name ?? '',
		about,
		age?.words ?? '',
	].filter((word) => word !== '');
	const header = (
		<span
			aria-label={intl.formatList(words, { style: 'narrow', type: 'conjunction' })}
			aria-rowspan={Math.max(1, allowed.length)}
			className={styles['account']}
			role='rowheader'
		>
			<span className={styles['name']}>
				<AgentProviderIcon agents={[agent]} gradientPrefix={gradientPrefix} />
				<CutName text={alone ? product : name} />
				{mark === null ? null : <WorkbenchMachineMarkText lineEnd mark={mark} />}
			</span>
			<span className={styles['about']}>
				{about === '' ? null : <span className={styles['words']}>{about}</span>}
				{age === null ? null : (
					<span className={styles['since']}>
						<span className={styles['age']} data-quiet={age.isFresh ? '' : undefined}>
							{about === '' ? age.words : `· ${age.words}`}
						</span>
					</span>
				)}
				{onAsk === undefined ? null : (
					<LimitRefresh agent={agent} asking={asking} quiet={told !== null} onAsk={onAsk} />
				)}
			</span>
		</span>
	);
	const allowanceOf = ({ cycle, models, window }: Allowed): React.ReactNode => (
		<Allowance
			intl={intl}
			models={models}
			now={now}
			shown={shown?.account === cycle.account && shown.window === cycle.window}
			window={window}
			onShow={() => onShow(cycle)}
		/>
	);
	return (
		<div className={styles['root']} data-limits-of='' role='rowgroup'>
			{/* The first row is the same one before and after an answer, so that the keys stay on its refresh. */}
			<div className={styles['row']} data-untold={first === undefined ? '' : undefined} role='row'>
				{header}
				{first === undefined ? null : allowanceOf(first)}
			</div>
			{others.map((each) => (
				<div
					key={`${each.cycle.account} ${each.cycle.window}`}
					className={styles['row']}
					role='row'
				>
					{allowanceOf(each)}
				</div>
			))}
			{refusal === null ? null : (
				<div className={styles['refusal']} role='row'>
					<span role='cell'>
						<span role='status'>{refusal}</span>
					</span>
				</div>
			)}
		</div>
	);
}

/** What stands in place of the allowances nobody was told of; a refusal has a line of its own. */
function untoldWords(
	intl: IntlShape,
	product: string,
	asking: LimitsAsking | undefined,
	refusal: string | null,
): string {
	if (refusal !== null) return '';
	return asking?.kind === 'asking'
		? intl.formatMessage(workbenchMessages.limitsAsking, { agent: product })
		: intl.formatMessage(workbenchMessages.limitsUntold);
}

interface AllowanceProps {
	readonly intl: IntlShape;
	/** The models it is for, when it is not for all. */
	readonly models: string | null;
	readonly now: number;
	/** Whether the page shows this time. */
	readonly shown: boolean;
	readonly window: UsageWindow;
	readonly onShow: () => void;
}

/** One limit: how long it runs, how much of it and of its time is gone, and when it starts again. */
function Allowance({ intl, models, now, onShow, shown, window }: AllowanceProps): React.ReactNode {
	const { estimated, minutes, span, used } = window;
	const said = (
		<>
			<span className={styles['length']}>
				{models === null ? null : <span className={styles['models']}>{models}</span>}
				<span>{`${models === null ? '' : ' · '}${formatAllowance(intl, minutes)}`}</span>
			</span>
			<span className={styles['meter']}>
				<LimitMeter now={now} window={window} />
			</span>
			<span>{used === null ? NOTHING : `${estimated ? '~' : ''}${formatShare(intl, used)}`}</span>
			<span className={styles['reset']}>
				{span === null ? '' : formatReset(intl, span.to, now)}
			</span>
		</>
	);
	return (
		<span className={styles['cell']} role='cell'>
			{span === null ? (
				<span className={styles['allowance']}>{said}</span>
			) : (
				<button aria-pressed={shown} className={styles['allowance']} type='button' onClick={onShow}>
					{said}
				</button>
			)}
		</span>
	);
}
