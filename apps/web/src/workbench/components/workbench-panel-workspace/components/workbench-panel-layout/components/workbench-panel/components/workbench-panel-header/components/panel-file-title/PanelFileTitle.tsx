import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchPanelFileTitle } from '../../../../../../../../../../types/workbench-panel-file';
import { isTextCutShort } from '../../../../../../../../../../utils/isTextCutShort';
import styles from './PanelFileTitle.module.css';

/** A file's title, its folder in gray before its name, which a tooltip shows whole where it is cut. */
export function PanelFileTitle({ folder, name }: WorkbenchPanelFileTitle): React.ReactNode {
	const [open, setOpen] = React.useState(false);
	const reference = React.useRef<HTMLDivElement>(null);
	return (
		<Tooltip
			open={open}
			onOpenChange={(next) => setOpen(next && isTextCutShort(reference.current))}
		>
			<TooltipTrigger
				render={
					<div
						className={styles['root']}
						data-slot='workbench-panel-header-title'
						ref={reference}
					/>
				}
			>
				<span className={styles['folder']}>{folder}</span>
				<span className={styles['name']}>{name}</span>
			</TooltipTrigger>
			<TooltipContent side='bottom'>{`${folder}${name}`}</TooltipContent>
		</Tooltip>
	);
}
