import { fileTimelineMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import * as React from 'react';

import styles from './TimelineNameInput.module.css';

interface TimelineNameInputProps {
	/** The name to start from. */
	readonly initial: string;
	/** The name was given, with what was typed, or the naming called off with null. */
	readonly onFinish: (name: string | null) => void;
}

/**
 * VS Code's input for an item's name in its row: Enter and leaving it give the name, Escape calls
 * the naming off.
 */
export function TimelineNameInput({ initial, onFinish }: TimelineNameInputProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const inputReference = React.useRef<HTMLInputElement>(null);
	const finished = React.useRef(false);
	const [value, setValue] = React.useState(initial);
	React.useLayoutEffect(() => {
		inputReference.current?.focus({ preventScroll: true });
		inputReference.current?.select();
	}, []);
	const finish = (name: string | null): void => {
		if (finished.current) return;
		finished.current = true;
		onFinish(name);
	};
	return (
		<Input
			aria-label={intl.formatMessage(fileTimelineMessages.renameInput)}
			className={styles['input']}
			onBlur={() => finish(value)}
			onChange={(event) => setValue(event.currentTarget.value)}
			onKeyDown={(event) => {
				if (event.nativeEvent.isComposing) return;
				if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
				// Enter and Escape stay with the input, away from the tree and the view around it.
				if (event.key === 'Enter') {
					event.stopPropagation();
					finish(value);
				} else if (event.key === 'Escape') {
					event.preventDefault();
					event.stopPropagation();
					finish(null);
				}
			}}
			ref={inputReference}
			size='xs'
			spellCheck={false}
			value={value}
		/>
	);
}
