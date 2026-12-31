import { type IntlShape, usagePageMessages } from '@orchbee/i18n';

import type { UsageMetric } from '../model/usage-view';

/** From this amount on, cents say nothing. */
const WHOLE_DOLLARS = 100;
const CENT = 0.01;
const PERCENT = 0.01;
/** Three digits tell amounts apart that are close, and every further one is noise. */
const DIGITS = 3;
/** From this many times on, a number of times says more than a percentage. */
const MANY_TIMES = 10;

function dollars(intl: IntlShape, amount: number, digits: number): string {
	return intl.formatNumber(amount, {
		currency: 'USD',
		currencyDisplay: 'narrowSymbol',
		maximumFractionDigits: digits,
		minimumFractionDigits: digits,
		style: 'currency',
	});
}

export function formatTokens(intl: IntlShape, amount: number): string {
	return intl.formatNumber(amount, { maximumSignificantDigits: DIGITS, notation: 'compact' });
}

/**
 * `amount` of dollars. Amounts that stand together are written like the largest of them, `beside`, so
 * that their digits line up.
 */
export function formatCost(intl: IntlShape, amount: number, beside = amount): string {
	const digits = beside >= WHOLE_DOLLARS ? 0 : 2;
	const least = digits === 0 ? 1 : CENT;
	return amount > 0 && amount < least / 2
		? `<${dollars(intl, least, digits)}`
		: dollars(intl, amount, digits);
}

/** `amount` as the page counts `metric`. */
export function formatMetric(
	intl: IntlShape,
	metric: UsageMetric,
	amount: number,
	beside = amount,
): string {
	switch (metric) {
		case 'cache-rate':
			return intl.formatNumber(amount, {
				maximumFractionDigits: 1,
				minimumFractionDigits: 1,
				style: 'percent',
			});
		case 'cost':
			return formatCost(intl, amount, beside);
		case 'tokens':
			return formatTokens(intl, amount);
		case 'requests':
		case 'conversations':
			return intl.formatNumber(Math.round(amount));
	}
}

/** A written amount in its digits and what they count, such as a percent sign or a word for millions. */
export function amountParts(written: string): { readonly digits: string; readonly unit: string } {
	const unit = /\D+$/u.exec(written)?.[0] ?? '';
	return { digits: written.slice(0, written.length - unit.length), unit };
}

export function formatShare(intl: IntlShape, share: number): string {
	const written = (value: number): string => intl.formatNumber(value, { style: 'percent' });
	return share > 0 && share < PERCENT / 2 ? `<${written(PERCENT)}` : written(share);
}

/** How `amount` of `metric` compares with `before`; null where the difference says nothing. */
export function formatChange(
	intl: IntlShape,
	metric: UsageMetric,
	amount: number | null,
	before: number | null,
): string | null {
	if (amount === null || before === null || before === 0) return null;
	const rate = metric === 'cache-rate';
	const change = rate ? (amount - before) / PERCENT : amount / before - 1;
	const size = Math.abs(change);
	if (size < (rate ? 0.05 : PERCENT / 2)) return null;
	let written = intl.formatNumber(size, { style: 'percent' });
	if (rate) {
		const points = intl.formatNumber(size, { maximumFractionDigits: size < 10 ? 1 : 0 });
		written = intl.formatMessage(usagePageMessages.metricPoints, { points });
	} else if (change >= MANY_TIMES) {
		const times = intl.formatNumber(amount / before, { maximumFractionDigits: 0 });
		written = intl.formatMessage(usagePageMessages.metricTimes, { times });
	}
	return intl.formatMessage(
		change > 0 ? usagePageMessages.metricUp : usagePageMessages.metricDown,
		{ change: written },
	);
}
