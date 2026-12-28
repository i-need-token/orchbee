import { ACCENT_COLORS, type AccentColorId } from '@orchbee/design-tokens/accent-color';
import { terminalSettingsMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import styles from './AccentColorRow.module.css';

const NAMES: Readonly<Record<AccentColorId, (typeof messages)[keyof typeof messages]>> = {
	amber: messages.accentColorNameAmber,
	clay: messages.accentColorNameClay,
	coral: messages.accentColorNameCoral,
	denim: messages.accentColorNameDenim,
	fern: messages.accentColorNameFern,
	ink: messages.accentColorNameInk,
	iris: messages.accentColorNameIris,
	jade: messages.accentColorNameJade,
	lagoon: messages.accentColorNameLagoon,
	rose: messages.accentColorNameRose,
	wisteria: messages.accentColorNameWisteria,
};

/**
 * The theme colors as the product's settings offer them, in one row: the themes' own first, half that of
 * the light theme the product starts with and half that of the dark one, then the ready ones, then any
 * other through the browser's own color picker, and the name of the one in use at the row's end.
 * `activateThemes` makes them work; the picker, which is nothing without script, shows from then on.
 */
export function AccentColorRow(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const label = t(messages.pageAccentColorLabel);
	const own = t(messages.pageAccentColorTheme);
	return (
		<div className={styles['row']} role='group' aria-label={label}>
			<span className={styles['label']} aria-hidden='true'>
				{label}
			</span>
			<div className={styles['colors']}>
				<Choice color='' name={own} pressed>
					<path className={styles['own']} data-theme='light' d='M12 0a12 12 0 0 0 0 24Z' />
					<path className={styles['own']} data-theme='dark' d='M12 0a12 12 0 0 1 0 24Z' />
				</Choice>
				{ACCENT_COLORS.map(({ color, id }) => (
					<Choice color={color} key={id} name={t(NAMES[id])}>
						<circle cx='12' cy='12' r='12' fill={color} />
					</Choice>
				))}
				<span className={styles['choice']}>
					<input
						className={styles['picker']}
						type='color'
						disabled
						aria-label={t(messages.pageAccentColorCustom)}
						data-themes-any-color=''
					/>
					<span className={styles['wheel']}>
						<span className={styles['mixed']} />
					</span>
				</span>
			</div>
			<span className={styles['name']} aria-hidden='true' data-themes-color-name=''>
				{own}
			</span>
		</div>
	);
}

/** One color to choose, a disc of what it holds (`children`). */
function Choice({
	color,
	name,
	pressed = false,
	children,
}: {
	color: string;
	name: string;
	pressed?: boolean;
	children: ReactNode;
}): ReactElement {
	return (
		<button
			className={styles['choice']}
			type='button'
			disabled
			aria-label={name}
			aria-pressed={pressed}
			data-themes-color={color}
		>
			<svg className={styles['disc']} viewBox='0 0 24 24' aria-hidden='true'>
				{children}
			</svg>
		</button>
	);
}
