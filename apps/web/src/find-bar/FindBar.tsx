import {
	Button,
	Input,
	Kbd,
	ProductIcon,
	Toggle,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './FindBar.module.css';

/** One way a find reads its text, as Match Case: a toggle at the field's end. */
interface FindBarOption {
	/** The mark the toggle shows, as `Aa`. */
	readonly glyph: string;
	/** The key that switches it while the bar has the keys, where it has one. */
	readonly keys?: string | undefined;
	readonly label: string;
	readonly onPressedChange: (pressed: boolean, event: Event) => void;
	readonly pressed: boolean;
}

/** The find field's own text and keys, which its host holds. */
interface FindBarField {
	readonly inputRef: React.Ref<HTMLInputElement>;
	/** Whether the text is refused as written, as a pattern that does not parse. */
	readonly invalid?: boolean | undefined;
	readonly maxLength?: number | undefined;
	readonly onChange: React.ChangeEventHandler<HTMLInputElement>;
	readonly onCompositionEnd?: React.CompositionEventHandler<HTMLInputElement> | undefined;
	readonly onKeyDown: React.KeyboardEventHandler<HTMLInputElement>;
	readonly placeholder: string;
	readonly value: string;
}

interface FindBarStep {
	readonly disabled: boolean;
	readonly label: string;
	readonly run: () => void;
}

interface FindBarProps {
	readonly close: { readonly label: string; readonly run: () => void };
	/** Where the find stands among its matches, or that it has none; null with nothing to say. */
	readonly count: string | null;
	readonly field: FindBarField;
	/**
	 * Whether the bar stands over what it searches, on a surface of its own; false in a band of its
	 * host's, where nothing can be drawn over what lies below.
	 */
	readonly floating: boolean;
	/** What the bar and its field are named. */
	readonly label: string;
	/** A sentence under the controls, as why a pattern was refused. */
	readonly message?: { readonly text: string; readonly tone: 'danger' | 'muted' } | null;
	readonly next: FindBarStep;
	/** The options the content's find has; a find that reads its text one way has none. */
	readonly options: readonly FindBarOption[];
	readonly onOptionsKeyDown?: React.KeyboardEventHandler<HTMLDivElement> | undefined;
	readonly previous: FindBarStep;
	/** The search's state for the host's styles and tests. */
	readonly state?: string | undefined;
	/**
	 * What a screen reader hears as the find goes on, in whole words where the count shows figures;
	 * `id` is what the field names as its description.
	 */
	readonly status: { readonly id: string; readonly text: string };
	/** Where the names of the controls show: above where what lies below cannot be drawn over. */
	readonly tooltipSide: 'bottom' | 'top';
}

/**
 * The find bar of every content, so that a find looks and answers the same in a terminal, a web page
 * and a file: the field with the content's options at its end, where the find stands among its
 * matches, Previous, Next and Close. Enter goes to the next match, Shift+Enter to the previous and
 * Escape closes, which the host's own keys carry out; a content without an option shows no toggle
 * for it. The host places the bar and sizes it; the bar fills the width it is given.
 */
export function FindBar({
	close,
	count,
	field,
	floating,
	label,
	message,
	next,
	onOptionsKeyDown,
	options,
	previous,
	state,
	status,
	tooltipSide,
}: FindBarProps): React.ReactNode {
	const steps = [
		{ icon: 'arrow-up', keys: '⇧↵', step: previous },
		{ icon: 'arrow-down', keys: '↵', step: next },
	] as const;
	return (
		<section
			aria-label={label}
			className={styles['root']}
			data-floating={floating || undefined}
			data-options={options.length}
			data-search-state={state}
			data-slot='find-bar'
			role='search'
		>
			<div className={styles['queryField']} data-slot='find-bar-query'>
				<Input
					aria-describedby={status.id}
					aria-invalid={field.invalid}
					aria-label={label}
					className={styles['input']}
					maxLength={field.maxLength}
					onChange={field.onChange}
					onCompositionEnd={field.onCompositionEnd}
					onKeyDown={field.onKeyDown}
					placeholder={field.placeholder}
					ref={field.inputRef}
					size='sm'
					spellCheck={false}
					value={field.value}
				/>
				{options.length === 0 ? null : (
					<div className={styles['optionControls']} onKeyDown={onOptionsKeyDown}>
						{options.map((option) => (
							<Tooltip key={option.glyph}>
								<TooltipTrigger
									render={
										<Toggle
											aria-label={option.label}
											className={styles['option']}
											onPressedChange={(pressed, details) =>
												option.onPressedChange(pressed, details.event)
											}
											pressed={option.pressed}
											size='icon-xs'
											variant='default'
										/>
									}
								>
									{option.glyph}
								</TooltipTrigger>
								<TooltipContent side={tooltipSide}>
									{option.label}
									{option.keys === undefined ? null : <Kbd>{option.keys}</Kbd>}
								</TooltipContent>
							</Tooltip>
						))}
					</div>
				)}
			</div>
			{count === null ? null : (
				<span aria-hidden='true' className={styles['resultCount']} data-slot='find-bar-count'>
					{count}
				</span>
			)}
			<div className={styles['actions']}>
				{steps.map(({ icon, keys, step }) => (
					<Tooltip key={icon}>
						<TooltipTrigger
							render={
								<Button
									aria-label={step.label}
									className={styles['action']}
									disabled={step.disabled}
									onClick={step.run}
									size='icon-xs'
									variant='ghost'
								/>
							}
						>
							<ProductIcon name={icon} />
						</TooltipTrigger>
						<TooltipContent side={tooltipSide}>
							{step.label}
							<Kbd>{keys}</Kbd>
						</TooltipContent>
					</Tooltip>
				))}
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={close.label}
								className={styles['action']}
								onClick={close.run}
								size='icon-xs'
								variant='ghost'
							/>
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side={tooltipSide}>
						{close.label}
						<Kbd>Esc</Kbd>
					</TooltipContent>
				</Tooltip>
			</div>
			{message === undefined || message === null ? null : (
				<p
					aria-hidden='true'
					className={styles['message']}
					data-slot='find-bar-message'
					data-tone={message.tone}
				>
					{message.text}
				</p>
			)}
			<p aria-live='polite' className={styles['status']} id={status.id} role='status'>
				{status.text}
			</p>
		</section>
	);
}
