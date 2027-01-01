// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { TooltipProvider } from '@orchbee/ui/components';
import { cleanup, render, screen } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, expect, it } from 'vitest';

import type { WorkbenchPlacement } from '../../../../../types/workbench-usage';
import type { AccountLine } from '../../../model/account-lines';
import { AccountLimitsTable } from '../AccountLimitsTable';

const HERE: WorkbenchPlacement = 'local';
const KEY = 'local claude .claude';

const UNTOLD: AccountLine = {
	agent: 'claude',
	asks: { account: { agent: 'claude', name: '.claude' }, machine: HERE },
	keys: [KEY],
	machine: HERE,
	name: '.claude',
	parts: [],
	plan: null,
	told: null,
};

const TOLD: AccountLine = {
	...UNTOLD,
	parts: [
		{
			agent: 'claude',
			key: KEY,
			long: { estimated: false, minutes: 10_080, reached: [], span: null, told: 0, used: 0.4 },
			machine: HERE,
			machines: [HERE],
			members: new Set([KEY]),
			models: null,
			name: '.claude',
			plan: null,
			short: null,
			told: 1,
		},
	],
	told: 1,
};

function table(line: AccountLine, asked: 'asking' | null): React.ReactNode {
	return (
		<OrchbeeI18nProvider locale='en-US'>
			<TooltipProvider>
				<AccountLimitsTable
					asked={new Map(asked === null ? [] : [[KEY, { kind: asked }]])}
					inSight
					lines={[line]}
					machineMark={() => null}
					now={0}
					shown={null}
					onAsk={() => undefined}
					onShow={() => undefined}
				/>
			</TooltipProvider>
		</OrchbeeI18nProvider>
	);
}

afterEach(cleanup);

it('keeps the keys on the refresh of an account when its first limits arrive', () => {
	const { rerender } = render(table(UNTOLD, null));
	const refresh = screen.getByRole('button');
	refresh.focus();
	rerender(table(UNTOLD, 'asking'));
	rerender(table(TOLD, null));
	expect(screen.getByText('40%')).toBeTruthy();
	expect(document.activeElement).toBe(refresh);
});
