import { agentObservationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import { DesktopFileIcon } from '../../../../../desktop-file-icon/DesktopFileIcon';
import { DesktopSearch } from '../../../../../desktop-search/DesktopSearch';
import { NavigationMark } from '../../../../../navigation-mark/NavigationMark';
import { StateGlyph } from '../../../../../state-glyph/StateGlyph';
import styles from './SearchPicture.module.css';

/** The product's Search with a word typed, and the Agent, the Workspace and the files that match it. It
 * is a picture labelled by `label`. */
export function SearchPicture({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['scene']}>
				<DesktopSearch
					query='cart'
					found={[
						{
							kind: 'agents',
							icon: <StateGlyph state='attention' host='desktop' />,
							label: 'Fix cart totals',
							detail: 'Codex',
							end: t(agentObservationMessages.statusNeedsAttention),
						},
						{
							kind: 'agents',
							icon: <StateGlyph state='working' host='desktop' />,
							label: 'Keep carts for a week',
							detail: 'Claude Code',
						},
						{
							kind: 'workspaces',
							icon: <NavigationMark name='cart-totals' color='violet' />,
							label: 'cart-totals',
							detail: 'shop',
						},
						{
							kind: 'files',
							icon: <DesktopFileIcon type='react' />,
							label: 'CartPage.tsx',
							detail: 'src/cart',
						},
					]}
				/>
			</div>
		</DesktopCloseUp>
	);
}
