import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { WorkbenchSidebarRowEnd } from '../../../../../../../workbench-layout-storage';
import type { WorkbenchSidebarRowEndChoice } from '../../../../../../types/workbench-sidebar-row-end';
import styles from './RowEndSwitch.module.css';

interface RowEndSwitchProps {
	readonly choice: WorkbenchSidebarRowEndChoice;
	/** What the card's line says, which the rows show at their end or not. */
	readonly part: keyof WorkbenchSidebarRowEnd;
}

const WORDS = {
	agent: {
		hide: workbenchMessages.sidebarRowEndHideAgent,
		show: workbenchMessages.sidebarRowEndShowAgent,
	},
	machine: {
		hide: workbenchMessages.sidebarRowEndHideMachine,
		show: workbenchMessages.sidebarRowEndShowMachine,
	},
	time: {
		hide: workbenchMessages.sidebarRowEndHideTime,
		show: workbenchMessages.sidebarRowEndShowTime,
	},
	workspaceMachine: {
		hide: workbenchMessages.sidebarRowEndHideMachine,
		show: workbenchMessages.sidebarRowEndShowMachine,
	},
} as const;

/**
 * The eye that ends a line of a card: open while every row of the card's kind shows at its end what
 * the line says. A press changes all of them at once and leaves the card where it is. Its tooltip
 * stands outside the card, which the person is still reading.
 */
export function RowEndSwitch({ choice: { shown, toggle }, part }: RowEndSwitchProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { hide, show } = WORDS[part];
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={intl.formatMessage(show)}
						aria-pressed={shown[part]}
						className={styles['switch']}
						data-slot='workbench-sidebar-row-end-switch'
						type='button'
						onClick={() => toggle(part)}
					/>
				}
			>
				<ProductIcon name={shown[part] ? 'eye' : 'eye-closed'} />
			</TooltipTrigger>
			<TooltipContent side='right'>{intl.formatMessage(shown[part] ? hide : show)}</TooltipContent>
		</Tooltip>
	);
}
