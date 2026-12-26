import { useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchRunningClock } from '../../../../../../model/WorkbenchRunningClock';
import styles from './WorkspaceAgentTime.module.css';

const MINUTE = 60_000;

type TimeUnit = 'day' | 'hour' | 'minute';

/**
 * A unit as English shortens it, `12m`, `2h` and `3d`. Every language's row shows this form:
 * the row has no width to spare, and `12分钟` or `12 Min.` would take it from the title.
 */
function shortForm(unit: TimeUnit): Intl.NumberFormat {
	return new Intl.NumberFormat('en-US', { style: 'unit', unit, unitDisplay: 'narrow' });
}

/** The units a time is said in, largest first, with their lengths in milliseconds. */
const UNITS = [
	{ length: 24 * 60 * MINUTE, short: shortForm('day'), unit: 'day' },
	{ length: 60 * MINUTE, short: shortForm('hour'), unit: 'hour' },
	{ length: MINUTE, short: shortForm('minute'), unit: 'minute' },
] as const;

/** The largest unit `milliseconds` fills at least once; none for the first minute, when the state itself is the news. */
function largestUnit(milliseconds: number): (typeof UNITS)[number] | undefined {
	return UNITS.find(({ length }) => milliseconds >= length);
}

/** How long a state has lasted in its largest whole unit, in the short form; empty for the first minute. */
function formatShort(milliseconds: number): string {
	const found = largestUnit(milliseconds);
	return found === undefined ? '' : found.short.format(Math.floor(milliseconds / found.length));
}

/** The same time in the words of the person's language, which a screen reader says. */
function formatWords(intl: IntlShape, milliseconds: number): string {
	const found = largestUnit(milliseconds);
	if (found === undefined) return '';
	return intl.formatNumber(Math.floor(milliseconds / found.length), {
		style: 'unit',
		unit: found.unit,
		unitDisplay: 'long',
	});
}

interface WorkspaceAgentTimeProps {
	readonly clock: WorkbenchRunningClock;
	/** Names the element that says the time in words, which the row's control is described by. */
	readonly descriptionId: string;
	/** When the row's state began, in Unix milliseconds. */
	readonly since: number;
}

/**
 * How long an Agent row's state has lasted, at the row's very end, so the rows' times read as one
 * column down the list. It draws again only once its text changes.
 */
export function WorkspaceAgentTime({
	clock,
	descriptionId,
	since,
}: WorkspaceAgentTimeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const read = (): string => formatShort(clock.time() - since);
	const text = useSyncExternalStore(clock.subscribe, read, read);
	if (text === '') return null;
	return (
		<>
			<span aria-hidden='true' className={styles['time']} data-slot='workbench-sidebar-agent-time'>
				{text}
			</span>
			<span hidden id={descriptionId}>
				{formatWords(intl, clock.time() - since)}
			</span>
		</>
	);
}
