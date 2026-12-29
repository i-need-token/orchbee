import { Input } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import {
	NavigationIcon,
	navigationIconTypedText,
	type NavigationIconPicture,
	type NavigationIconView,
} from '../../../navigation-icon';
import styles from './NavigationIconLetters.module.css';

interface NavigationIconLettersProps {
	/** Whether the icon shows the characters of its name by itself, as a Workspace in a Project does. */
	readonly followsName: boolean;
	/** Names the field. */
	readonly label: string;
	/** Whether those characters stand for it in some place by themselves, as on a Project's tile. */
	readonly nameShows: boolean;
	/** The picture of the name: its letters, else the emoji it begins with, else the folder. */
	readonly ofName: NavigationIconView;
	readonly picture: NavigationIconPicture | undefined;
	/** The typed characters as the icon shows them. */
	readonly typedView: (text: string) => NavigationIconView;
	readonly onChoose: (picture: NavigationIconPicture | undefined) => void;
}

/**
 * The icon's own characters: one large picture of them and the field that changes them. The field
 * takes what the person types as typed, two characters at most, or one that fills a square, as a
 * Chinese character or an emoji does; left empty, the icon shows the characters of the name. The
 * picture has the icon's color wherever these characters show, and stands plain while the icon shows
 * another kind; a press on it returns to the characters.
 */
export function NavigationIconLetters({
	followsName,
	label,
	nameShows,
	ofName,
	picture,
	typedView,
	onChoose,
}: NavigationIconLettersProps): ReactNode {
	const [typed, setTyped] = useState(() =>
		picture?.kind === 'letters' ? (picture.text ?? '') : '',
	);
	const keep = (text: string): void => {
		const kept = navigationIconTypedText(text);
		setTyped(kept ?? '');
		if (kept !== null) onChoose({ kind: 'letters', text: kept });
		// Without typed characters the icon shows those of the name, which some do by themselves.
		else onChoose(followsName ? undefined : { kind: 'letters' });
	};
	const chosen = picture === undefined ? followsName : picture.kind === 'letters';
	const shows = chosen || (picture === undefined && nameShows);
	const view =
		picture?.kind === 'letters' && picture.text !== undefined ? typedView(picture.text) : ofName;
	let shown = label;
	if (view.kind === 'letters') shown = view.text;
	else if (view.kind === 'emoji') shown = view.emoji;
	return (
		<div className={styles['root']}>
			<button
				aria-label={shown}
				aria-pressed={chosen}
				className={styles['picture']}
				type='button'
				onClick={() => {
					if (!chosen) keep(typed);
				}}
			>
				<NavigationIcon plain={!shows} size='preview' view={view} />
			</button>
			<Input
				aria-label={label}
				autoCapitalize='off'
				autoComplete='off'
				className={styles['field']}
				placeholder={ofName.kind === 'letters' ? ofName.text : undefined}
				size='sm'
				spellCheck={false}
				value={typed}
				onChange={(event) => {
					// While an input method composes a character, the field holds its unfinished text.
					if (event.nativeEvent instanceof InputEvent && event.nativeEvent.isComposing) {
						setTyped(event.currentTarget.value);
					} else {
						keep(event.currentTarget.value);
					}
				}}
				onCompositionEnd={(event) => keep(event.currentTarget.value)}
				// The field holds no more than an icon shows, so typing replaces what it holds.
				onFocus={(event) => event.currentTarget.select()}
			/>
		</div>
	);
}
