import type { ReactElement } from 'react';

import { stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing } from '../figure/tellStory';
import { NavigationMark, type NavigationMarkColor } from '../navigation-mark/NavigationMark';
import { ProductIcon } from '../product-icon/ProductIcon';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopRail.module.css';

/** A Project as the rail shows it. `state` is that of its Agent that asks for the person first: the
 * rail shows it only while one waits for them or has failed. */
export interface DesktopRailProject {
	readonly name: string;
	readonly color: NavigationMarkColor;
	readonly state?: Changing<AgentState>;
}

/**
 * The narrow bar at the start of the desktop application's window, under the traffic lights: the
 * product's mark, then a tile for each Project, and at its foot the doors of Ports & Processes and of
 * Settings. While the Sidebar's list stands beside it (`beside`), a hairline parts the two, and what the
 * list holds is raised: the mark for every Project, or the tile of the one it is `chosen` for.
 */
export function DesktopRail({
	projects,
	chosen,
	beside,
}: {
	projects: readonly DesktopRailProject[];
	chosen?: string | undefined;
	beside: boolean;
}): ReactElement {
	return (
		<div className={styles['rail']} data-beside={beside ? '' : undefined}>
			<span
				className={styles['all']}
				data-current={beside && chosen === undefined ? '' : undefined}
			>
				<ProductMark />
			</span>
			<span className={styles['projects']}>
				{projects.map(({ name, color, state }) => (
					<span
						className={styles['project']}
						data-current={beside && chosen === name ? '' : undefined}
						key={name}
					>
						<NavigationMark name={name} color={color} size='tile' />
						{state === undefined ? null : (
							<span
								className={styles['state']}
								data-state={stillOf(state)}
								data-states={trackOf(state)}
							>
								<StateGlyph state={state} host='desktop' />
							</span>
						)}
					</span>
				))}
			</span>
			<span className={styles['foot']}>
				<span className={styles['door']}>
					<ProductIcon name='plug' />
				</span>
				<span className={styles['door']}>
					<ProductIcon name='settings' />
				</span>
			</span>
		</div>
	);
}

/** The product's mark as `resources/icon.svg` draws it, in its own colors on every theme. */
function ProductMark(): ReactElement {
	return <img className={styles['mark']} src='/icon.svg' alt='' width='24' height='24' />;
}
