import { TooltipProvider } from '@orchbee/ui/components';
import { RouterProvider } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import type { WebApplicationRouter } from '../../application-routing';
import type { ApplicationLocaleSource } from '../../application-locale';
import { ApplicationLocaleProvider } from '../../application-locale-provider';
import {
	ProjectedTerminalSurfaceCapabilityContext,
	type ProjectedTerminalSurfaceCapability,
} from '../projected-terminal-surface';
import { WorkbenchRenderBoundary } from '../workbench-render-boundary';

import styles from './WorkbenchClientApplication.module.css';

export interface WorkbenchClientApplicationProps {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly children?: ReactNode;
	/**
	 * What covers the Workbench while the window cannot use it, such as a stopped Session's page. The
	 * Workbench stays mounted beneath it, inert and claiming no window region, so nothing it holds is
	 * lost or acts.
	 */
	readonly cover?: ReactNode;
	/** What takes the Workbench's place when it fails to render; `children` stay beside it. */
	readonly failure: ReactNode;
	readonly router: WebApplicationRouter;
	readonly terminalSurfaceCapability: ProjectedTerminalSurfaceCapability;
}

export function WorkbenchClientApplication({
	applicationLocaleSource,
	children,
	cover,
	failure,
	router,
	terminalSurfaceCapability,
}: WorkbenchClientApplicationProps): ReactNode {
	const covered = cover !== undefined && cover !== null;
	return (
		<ProjectedTerminalSurfaceCapabilityContext.Provider value={terminalSurfaceCapability}>
			<ApplicationLocaleProvider source={applicationLocaleSource}>
				<TooltipProvider>
					<>
						<div
							className={styles['workbench']}
							data-covered={covered || undefined}
							data-slot='workbench-client-workbench'
							inert={covered || undefined}
						>
							<WorkbenchRenderBoundary fallback={() => failure} site='workbench-render'>
								<RouterProvider router={router} />
							</WorkbenchRenderBoundary>
						</div>
						{cover}
						{children}
					</>
				</TooltipProvider>
			</ApplicationLocaleProvider>
		</ProjectedTerminalSurfaceCapabilityContext.Provider>
	);
}
