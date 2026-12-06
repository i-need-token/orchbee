import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import styles from './PalettePreview.module.css';

// The fields of color the story may stand on, cobalt first, which the page shows by default.
const PALETTES = [
	{ name: 'cobalt', label: messages.paletteCobalt },
	{ name: 'sky', label: messages.paletteSky },
	{ name: 'violet', label: messages.paletteViolet },
	{ name: 'sand', label: messages.paletteSand },
	{ name: 'neutral', label: messages.paletteNeutral },
] as const;

// Preview only: a column of swatches at the screen's left edge that picks the field of color the
// story stands on, so the owner can choose one. It goes, with the fields not chosen, once one is. Script
// shows it.
export function PalettePreview(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div
			className={styles['preview']}
			role='group'
			aria-label={t(messages.paletteLabel)}
			data-palette-preview=''
			hidden
		>
			{PALETTES.map(({ name, label }) => (
				<button
					className={styles['swatch']}
					type='button'
					aria-label={t(label)}
					aria-pressed='false'
					title={t(label)}
					data-palette-choice={name}
					key={name}
				/>
			))}
		</div>
	);
}
