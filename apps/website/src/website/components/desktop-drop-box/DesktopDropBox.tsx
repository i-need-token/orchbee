import type { ReactElement } from 'react';

import { Codicon, type CodiconName } from '../codicon/Codicon';
import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './DesktopDropBox.module.css';

/**
 * Where a dragged Tab would go if the person let it go now: the half of an Area on a `side`, lit, with
 * the row it would have there and its Tab in it. It lies over the positioned box of that Area.
 */
export function DesktopDropBox({
	side,
	title,
	icon,
	cue,
}: {
	side: 'right' | 'below';
	title: string;
	icon: { readonly codicon: CodiconName } | { readonly file: DesktopFileType };
	cue: Cue;
}): ReactElement {
	return (
		<div className={styles['box']} data-side={side} data-cue={cueOf(cue)}>
			<span className={styles['row']}>
				<span className={styles['tab']}>
					<span className={styles['icon']}>
						{'file' in icon ? (
							<DesktopFileIcon type={icon.file} />
						) : (
							<Codicon name={icon.codicon} />
						)}
					</span>
					{title}
				</span>
			</span>
		</div>
	);
}
