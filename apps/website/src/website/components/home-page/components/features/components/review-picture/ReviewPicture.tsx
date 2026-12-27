import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import { DesktopDiff, type DiffLine } from '../../../../../desktop-diff/DesktopDiff';
import { DesktopFileBar, type DesktopChange } from '../../../../../desktop-file-bar/DesktopFileBar';
import { DesktopFloatingWindow } from '../../../../../desktop-floating-window/DesktopFloatingWindow';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import styles from './ReviewPicture.module.css';

// Code, names and the commit's message are English in every page language.
const OPENED = 'totals.ts';

const LINES: readonly DiffLine[] = [
	" import type { Item } from './item';",
	' ',
	' export function total(cart: Item[]) {',
	' \tlet sum = 0;',
	' \tfor (const { price, qty } of cart) {',
	'-\t\tsum += ⟦round(⟧price * qty⟦)⟧;',
	'+\t\tsum += price * qty;',
	' \t}',
	'-\treturn sum;',
	'+\treturn ⟦round(⟧sum⟦)⟧;',
	' }',
	' ',
	' /** To whole cents. */',
	' function round(value: number) {',
	' \treturn Math.round(value * 100) / 100;',
	' }',
];

const CHANGES: readonly DesktopChange[] = [
	{ name: OPENED, type: 'typescript', folder: 'src/cart', status: 'modified', selected: true },
	{ name: 'totals.test.ts', type: 'typescript-test', folder: 'src/cart', status: 'modified' },
	{ name: 'Receipt.tsx', type: 'react', folder: 'src/checkout', status: 'modified' },
	{ name: 'samples.ts', type: 'typescript', folder: 'src/cart', status: 'untracked' },
];

/** A review in the application: the floating window with the changes of the file a person opened, beside
 * the File Bar, whose Source Control lists every changed file and commits them. It is a picture labelled
 * by `label`. */
export function ReviewPicture({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['scene']}>
				<DesktopFloatingWindow
					strip={
						<DesktopTabStrip
							end='floating'
							tabs={[
								{
									title: t(sourceControlMessages.changeTitle, {
										name: OPENED,
										version: 'workingTree',
									}),
									file: 'typescript',
									passing: true,
								},
							]}
						/>
					}
				>
					<DesktopDiff lines={LINES} />
				</DesktopFloatingWindow>
				<DesktopFileBar
					repository='shop'
					message='Round totals once, at the end'
					changes={CHANGES}
				/>
			</div>
		</DesktopCloseUp>
	);
}
