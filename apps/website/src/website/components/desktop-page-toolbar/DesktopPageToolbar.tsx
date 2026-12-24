import type { ReactElement } from 'react';

import { Codicon, type CodiconName } from '../codicon/Codicon';
import styles from './DesktopPageToolbar.module.css';

function Tool({ icon }: { icon: CodiconName }): ReactElement {
	return (
		<span className={styles['tool']}>
			<Codicon name={icon} />
		</span>
	);
}

/** The toolbar of a page of the desktop application, such as Git Graph's: the buttons before its switch
 * (`lead`), the switch, whose first choice is on, the field that filters the page where it has room for
 * one, and the buttons at its end (`tools`). */
export function DesktopPageToolbar({
	lead = [],
	choices,
	filter,
	tools = [],
}: {
	lead?: readonly CodiconName[];
	choices: readonly { readonly label: string; readonly icon?: CodiconName }[];
	filter?: string;
	tools?: readonly CodiconName[];
}): ReactElement {
	return (
		<div className={styles['toolbar']}>
			{lead.map((icon) => (
				<Tool icon={icon} key={icon} />
			))}
			<span className={styles['switch']}>
				{choices.map(({ label, icon }, index) => (
					<span
						className={styles['choice']}
						data-selected={index === 0 ? '' : undefined}
						key={label}
					>
						{icon === undefined ? null : <Codicon name={icon} />}
						{label}
					</span>
				))}
			</span>
			{filter === undefined ? null : (
				<span className={styles['field']}>
					<Codicon name='search' />
					<span className={styles['placeholder']}>{filter}</span>
				</span>
			)}
			{tools.length === 0 ? null : (
				<span className={styles['tools']}>
					{tools.map((icon) => (
						<Tool icon={icon} key={icon} />
					))}
				</span>
			)}
		</div>
	);
}
