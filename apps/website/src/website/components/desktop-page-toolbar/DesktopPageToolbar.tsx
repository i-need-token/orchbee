import type { ReactElement } from 'react';

import { ProductIcon, type ProductIconName } from '../product-icon/ProductIcon';
import styles from './DesktopPageToolbar.module.css';

/** A button of the toolbar: its icon, and after it how many things wait for it. */
interface DesktopPageTool {
	readonly icon: ProductIconName;
	readonly count?: number;
}

function Tool({ tool: { icon, count } }: { tool: DesktopPageTool }): ReactElement {
	return (
		<span className={styles['tool']}>
			<ProductIcon name={icon} />
			{count === undefined ? null : <span className={styles['count']}>{count}</span>}
		</span>
	);
}

/** The toolbar of a page of the desktop application, such as Git Graph's: the buttons before its switch
 * (`lead`), the switch, whose first choice is on, the field that searches the page, and the buttons
 * after it (`tools`). */
export function DesktopPageToolbar({
	lead = [],
	choices,
	field,
	tools = [],
}: {
	lead?: readonly DesktopPageTool[];
	choices: readonly { readonly label: string; readonly icon?: ProductIconName }[];
	field: string;
	tools?: readonly DesktopPageTool[];
}): ReactElement {
	return (
		<div className={styles['toolbar']}>
			{lead.map((tool) => (
				<Tool tool={tool} key={tool.icon} />
			))}
			<span className={styles['switch']}>
				{choices.map(({ label, icon }, index) => (
					<span
						className={styles['choice']}
						data-selected={index === 0 ? '' : undefined}
						key={label}
					>
						{icon === undefined ? null : <ProductIcon name={icon} />}
						{label}
					</span>
				))}
			</span>
			<span className={styles['field']}>
				<ProductIcon name='search' />
				<span className={styles['placeholder']}>{field}</span>
			</span>
			{tools.length === 0 ? null : (
				<span className={styles['tools']}>
					{tools.map((tool) => (
						<Tool tool={tool} key={tool.icon} />
					))}
				</span>
			)}
		</div>
	);
}
