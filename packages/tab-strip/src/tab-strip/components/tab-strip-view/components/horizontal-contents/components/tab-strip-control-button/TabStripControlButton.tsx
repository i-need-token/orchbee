import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import styles from './TabStripControlButton.module.css';
import type { MouseEventHandler, PointerEventHandler, ReactNode } from 'react';
import { joinClassNames } from '../../../../../../utils/tab-strip-internals';

interface TabStripControlButtonProps {
	type?: 'button' | 'reset' | 'submit';
	/** Names the button, and shows as its tooltip while it draws an icon alone. */
	'aria-label': string;
	/** A button that opens a menu names it and says whether it is open. */
	'aria-expanded'?: boolean;
	'aria-haspopup'?: 'menu';
	disabled?: boolean;
	tabIndex?: number;
	onClick?: MouseEventHandler<HTMLButtonElement>;
	onContextMenu?: MouseEventHandler<HTMLButtonElement>;
	/** Hears a press before an open menu does, which closes with it. */
	onPointerDownCapture?: PointerEventHandler<HTMLButtonElement>;
	icon?: ReactNode;
	label?: ReactNode;
	variantClass?: keyof typeof styles;
	inlineStart?: number;
	frameCondensed?: boolean;
}

export function TabStripControlButton({
	icon,
	label,
	frameCondensed = false,
	type = 'button',
	'aria-label': ariaLabel,
	'aria-expanded': ariaExpanded,
	'aria-haspopup': ariaHasPopup,
	disabled,
	tabIndex = -1,
	onClick,
	onContextMenu,
	onPointerDownCapture,
	variantClass,
	inlineStart,
}: TabStripControlButtonProps): ReactNode {
	const button = (
		<button
			type={type}
			aria-label={ariaLabel}
			aria-expanded={ariaExpanded}
			aria-haspopup={ariaHasPopup}
			disabled={disabled}
			tabIndex={tabIndex}
			onClick={onClick}
			onContextMenu={onContextMenu}
			onPointerDownCapture={onPointerDownCapture}
			className={joinClassNames(
				styles['ct-tab-strip-control-button'],
				variantClass === undefined ? undefined : styles[variantClass],
			)}
			data-frame-condensed={frameCondensed || undefined}
			data-tab-strip-new-tab={variantClass === 'ct-new-tab' || undefined}
			style={{
				'--ob-comp-tab-strip-inline-start':
					inlineStart === undefined ? undefined : `${inlineStart}px`,
			}}
		/>
	);
	const content = (
		<span
			className={styles['ct-tab-strip-control-button__target']}
			data-tab-strip-control-target=''
		>
			{icon ? (
				<span className={styles['ct-tab-strip-control-button__icon']} aria-hidden='true'>
					{icon}
				</span>
			) : null}
			{label}
		</span>
	);
	// A button with words says what it does; one with an icon alone names itself under the pointer,
	// except while the menu it opened stands where the name would.
	return (
		<Tooltip disabled={label !== undefined || ariaExpanded === true}>
			<TooltipTrigger render={button}>{content}</TooltipTrigger>
			<TooltipContent side='bottom'>{ariaLabel}</TooltipContent>
		</Tooltip>
	);
}
