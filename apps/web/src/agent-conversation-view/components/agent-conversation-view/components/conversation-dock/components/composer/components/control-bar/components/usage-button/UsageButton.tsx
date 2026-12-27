import { useOrchbeeIntl } from '@orchbee/i18n';
import { Popover, PopoverContent, PopoverTrigger } from '@orchbee/ui/components';
import { useRef, type ReactNode, type RefObject } from 'react';

import type { MenuFocus } from '../../../../hooks/useMenuFocus';
import type { UsageShown } from '../../types/usage-shown';
import { UsageFace } from '../usage-face/UsageFace';
import styles from './UsageButton.module.css';

interface UsageButtonProps {
	/** What the button shows; null for no button, where the details still open for a command. */
	readonly shown: UsageShown | null;
	/** Whether the share has room beside its ring. */
	readonly roomy: boolean;
	/** The bar the details stand at where there is no button. */
	readonly bar: RefObject<HTMLElement | null>;
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
	/** Hands the keys on as the details close. */
	readonly focus: MenuFocus;
	/** How much the Agent used, and what can be done about it. */
	readonly children: ReactNode;
}

/** How long the mouse rests on the button before the details show by themselves. */
const RESTS_MS = 300;

/**
 * How much of its context the conversation takes, and of the person's quota once that runs low, as a
 * button whose details show as the mouse rests on it, or for a press, a tap or a key. A press while the
 * mouse brought them keeps them, until the next one.
 */
export function UsageButton({
	bar,
	children,
	focus,
	onOpenChange,
	open,
	roomy,
	shown,
}: UsageButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	// Whether the details show only for as long as the mouse is there.
	const byMouse = useRef(false);
	const label =
		shown === null
			? ''
			: intl.formatList(
					[shown.context?.label, shown.quota].filter((part) => part !== undefined && part !== null),
					{ style: 'narrow', type: 'conjunction' },
				);
	return (
		<Popover
			open={open}
			onOpenChange={(next, details) => {
				const mouse = details.reason === 'trigger-hover';
				if (next) byMouse.current = mouse;
				else if (byMouse.current && details.reason === 'trigger-press') {
					byMouse.current = false;
					return;
				} else if (!byMouse.current && mouse) return;
				focus.onOpenChange(next, details);
				onOpenChange(next);
			}}
		>
			{shown === null ? null : (
				<PopoverTrigger
					openOnHover
					delay={RESTS_MS}
					render={<button aria-label={label} className={styles['root']} type='button' />}
				>
					<UsageFace roomy={roomy} shown={shown} />
				</PopoverTrigger>
			)}
			<PopoverContent
				align='end'
				anchor={shown === null ? bar : undefined}
				finalFocus={focus.finalFocus}
				side='top'
			>
				{children}
			</PopoverContent>
		</Popover>
	);
}
