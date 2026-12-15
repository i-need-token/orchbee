import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';

import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../../../workbench-keyboard-scopes';
import type { FileOverlayPanelView as PanelFileView } from '../../../../../../file-overlay-contract';
import {
	FileOverlayHostActionScope,
	FileOverlayHostView,
	useFileOverlayHostDispatch,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostHandContentFocus,
} from '../../../../contexts/file-overlay-host-store';
import { FileTabContent } from '../../../file-overlay-frame/components/file-tab-content/FileTabContent';
import { FileTabHeldElsewhereContext } from '../../../file-overlay-frame/components/file-tab-content/contexts/file-tab-held-elsewhere';
import { FileOverlayFrameStoreProvider } from '../../../file-overlay-frame/contexts/file-overlay-frame-store';
import styles from './FileOverlayPanelView.module.css';

interface FileOverlayPanelViewProps {
	/** Whether the view shows the active tab, which acts for it and takes the keys asked for it. */
	readonly active: boolean;
	readonly view: PanelFileView;
}

/**
 * The view that a Panel shows of a file content: the content of its tab, as the overlay's frame draws
 * the active tab's, with the editor that tab chose, or the content's title where this Client cannot
 * read it. The view the keys go into makes its tab the active one, and the active view takes the
 * keys the Workbench asks for, also when it shows only after the ask, holding them until its content
 * can. Its content registers its Actions in the view's own scope, as every mounted view and the
 * overlay's frame register the same ones, and the overlay's shortcuts in the view run them there.
 * What the content adds to a title row, as VS Code's editors add their title actions, stays within
 * the view, which has no such row.
 */
export function FileOverlayPanelView({ active, view }: FileOverlayPanelViewProps): ReactNode {
	const { actionScopeId, heldElsewhere, label, tabId } = view;
	const intl = useOrchbeeIntl();
	const dispatch = useFileOverlayHostDispatch();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const focusRequest = useFileOverlayHostFocusRequest();
	const handContentFocus = useFileOverlayHostHandContentFocus();
	const rootReference = useRef<HTMLDivElement>(null);
	const scope = useMemo(
		() => actionRuntime.createScope(actionScopeId, actionScope),
		[actionRuntime, actionScope, actionScopeId],
	);
	const keyboardScope = useMemo<WorkbenchKeyboardScope>(
		() => ({ actionScope: scope, kind: 'file-overlay' }),
		[scope],
	);
	useWorkbenchKeyboardScope(rootReference, keyboardScope);
	useLayoutEffect(() => {
		const root = rootReference.current;
		if (!active || tabId === null || root === null || focusRequest.count === 0) return;
		if (focusRequest.take()) handContentFocus(tabId, root);
	}, [active, focusRequest, handContentFocus, tabId]);
	return (
		<div
			className={styles['root']}
			data-slot='file-overlay-panel-view'
			ref={rootReference}
			// A press where nothing takes focus keeps the keys in the view, as in the overlay's frame.
			tabIndex={-1}
			onFocus={() => {
				if (tabId !== null && !active) dispatch({ id: tabId, type: 'tab-activated' });
			}}
		>
			{tabId === null ? (
				<p className={styles['unreadable']}>
					{intl.formatMessage(fileOverlayMessages.panelViewUnreadable, { name: label })}
				</p>
			) : (
				<>
					{heldElsewhere ? (
						<p className={styles['heldElsewhere']} role='status'>
							{intl.formatMessage(fileOverlayMessages.panelViewHeldElsewhere)}
						</p>
					) : null}
					<FileTabHeldElsewhereContext.Provider value={heldElsewhere}>
						<FileOverlayHostView active={active}>
							<FileOverlayHostActionScope scope={scope}>
								<FileOverlayFrameStoreProvider>
									<FileTabContent shownTab={tabId} />
								</FileOverlayFrameStoreProvider>
							</FileOverlayHostActionScope>
						</FileOverlayHostView>
					</FileTabHeldElsewhereContext.Provider>
				</>
			)}
		</div>
	);
}
