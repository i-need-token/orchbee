import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
	ProductIcon,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { KeyboardEvent, ReactNode, Ref } from 'react';

interface GitGraphFieldProps {
	/** What follows the text, before the button that clears it. */
	readonly children?: ReactNode;
	readonly icon: ProductIconName;
	/** Its accessible name. */
	readonly label: string;
	readonly onChange: (value: string) => void;
	readonly onKeyDown?: ((event: KeyboardEvent<HTMLInputElement>) => void) | undefined;
	readonly placeholder: string;
	readonly reference?: Ref<HTMLInputElement> | undefined;
	readonly value: string;
}

/** A field that narrows down or searches as it is typed in, which Escape empties. */
export function GitGraphField({
	children,
	icon,
	label,
	onChange,
	onKeyDown,
	placeholder,
	reference,
	value,
}: GitGraphFieldProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<InputGroup size='xs'>
			<InputGroupAddon>
				<ProductIcon name={icon} />
			</InputGroupAddon>
			<InputGroupInput
				aria-label={label}
				placeholder={placeholder}
				ref={reference}
				spellCheck={false}
				value={value}
				onChange={(event) => onChange(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key === 'Escape' && value !== '') {
						event.preventDefault();
						event.stopPropagation();
						onChange('');
					}
					onKeyDown?.(event);
				}}
			/>
			<InputGroupAddon align='inline-end'>
				{children}
				{value === '' ? null : (
					<InputGroupButton
						aria-label={intl.formatMessage(gitGraphMessages.findClear)}
						size='icon-xs'
						onClick={() => onChange('')}
					>
						<ProductIcon name='close' />
					</InputGroupButton>
				)}
			</InputGroupAddon>
		</InputGroup>
	);
}
