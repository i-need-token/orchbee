import type { ReactElement, ReactNode } from 'react';

import { Codicon } from '../codicon/Codicon';
import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './DesktopDialog.module.css';

/** A button that ends a dialog, with the key that does the same. `place` names it for a figure's
 * pointer. */
interface DesktopDialogButton {
	readonly label: string;
	readonly keyName?: string;
	readonly place?: string;
}

/**
 * A dialog of the desktop application in the middle of its window, which it dims: its title, what it
 * asks (`children`), and the buttons that cancel and confirm it. One that `removes` something confirms
 * it in red and has no close button of its own. It is a DesktopWindow's `over`.
 */
export function DesktopDialog({
	title,
	removes = false,
	cancel,
	confirm,
	cue,
	children,
}: {
	title: string;
	removes?: boolean;
	cancel: DesktopDialogButton;
	confirm: DesktopDialogButton;
	cue: Cue;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['layer']} data-cue={cueOf(cue)}>
			<div className={styles['dialog']}>
				<span className={styles['title']}>{title}</span>
				{children}
				<span className={styles['buttons']}>
					<Button button={cancel} look='outline' />
					<Button button={confirm} look={removes ? 'danger' : 'primary'} />
				</span>
				{removes ? null : (
					<span className={styles['close']}>
						<Codicon name='close' />
					</span>
				)}
			</div>
		</div>
	);
}

function Button({
	button: { label, keyName, place },
	look,
}: {
	button: DesktopDialogButton;
	look: 'outline' | 'primary' | 'danger';
}): ReactElement {
	return (
		<span className={styles['button']} data-look={look}>
			{label}
			{keyName === undefined ? null : <span className={styles['key']}>{keyName}</span>}
			{place === undefined ? null : <span className={styles['place']} data-place={place} />}
		</span>
	);
}
