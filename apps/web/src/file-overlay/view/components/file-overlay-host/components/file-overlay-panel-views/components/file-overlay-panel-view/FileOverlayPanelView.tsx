import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
	type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { codeEditorCompactness } from '../../../../../../../../code-editor';
import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../../../workbench-keyboard-scopes';
import type { FileOverlayPanelView as PanelFileView } from '../../../../../../file-overlay-contract';
import {
	FileOverlayHostActionScope,
	FileOverlayHostView,
	FileOverlayHostViewTab,
	useFileOverlayHostDispatch,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostHandContentFocus,
} from '../../../../contexts/file-overlay-host-store';
import { FileOverlayInfoRow } from '../../../file-overlay-frame/components/file-overlay-info-row/FileOverlayInfoRow';
import { FileTabTitleActions } from '../../../file-overlay-frame/components/file-tab-title-actions/FileTabTitleActions';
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
 * can. Its content registers its Actions in the view's own scope, where the overlay's shortcuts in
 * the view run them, and what it adds to a title row, as VS Code's editors add their title actions,
 * shows in the Panel's title bar or its Tab's row, whose presses leave the keys in the view. Under the
 * content, the overlay's info row shows the view's own editor, whether or not its tab is the active
 * one, but not in picture-in-picture, which shows the content alone.
 */
export function FileOverlayPanelView({ active, view }: FileOverlayPanelViewProps): ReactNode {
	const {
		actionScopeId,
		heldElsewhere,
		label,
		offerTitleMenu,
		tabId,
		titleActions,
		titleActionsMost,
		titleActionsSize,
	} = view;
	const intl = useOrchbeeIntl();
	const dispatch = useFileOverlayHostDispatch();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const focusRequest = useFileOverlayHostFocusRequest();
	const handContentFocus = useFileOverlayHostHandContentFocus();
	const rootReference = useRef<HTMLDivElement>(null);
	const isCompact = () => codeEditorCompactness.isCompact(rootReference.current);
	const compact = useSyncExternalStore(codeEditorCompactness.subscribe, isCompact);
	// Each view's content registers the same Actions as another view of the same kind would.
	const scope = useMemo(
		() => actionRuntime.createScope(actionScopeId, actionScope),
		[actionRuntime, actionScope, actionScopeId],
	);
	const keyboardScope = useMemo<WorkbenchKeyboardScope>(
		() => ({ actionScope: scope, kind: 'file-overlay' }),
		[scope],
	);
	useWorkbenchKeyboardScope(rootReference, keyboardScope);
	const keysArea = useMemoizedFn(() => rootReference.current);
	// What of the view last had the keys, which a row of the menu beside it gives them back to.
	const keysReference = useRef<HTMLElement | null>(null);
	const focusView = useMemoizedFn(() => {
		const last = keysReference.current;
		(last?.isConnected === true ? last : rootReference.current)?.focus({ preventScroll: true });
	});
	const hostMenu = useMemo(
		() => (offerTitleMenu === undefined ? undefined : { focusView, offer: offerTitleMenu }),
		[focusView, offerTitleMenu],
	);
	useLayoutEffect(() => {
		const root = rootReference.current;
		if (!active || tabId === null || root === null || focusRequest.count === 0) return;
		if (focusRequest.take()) handContentFocus(tabId, root, focusRequest.stands);
	}, [active, focusRequest, handContentFocus, tabId]);
	const takeAction = useMemoizedFn(({ target }: FocusEvent) => {
		if (target instanceof HTMLElement) keysReference.current = target;
		if (tabId !== null && !active) dispatch({ id: tabId, type: 'tab-activated' });
	});
	// The page of an HTML or a PDF file stands in the view without being drawn below it, so React
	// would not tell of its focus here.
	useEffect(() => {
		const root = rootReference.current;
		root?.addEventListener('focusin', takeAction);
		return () => root?.removeEventListener('focusin', takeAction);
	}, [takeAction]);
	return (
		<div
			className={styles['root']}
			data-slot='file-overlay-panel-view'
			ref={rootReference}
			// A press where nothing takes focus keeps the keys in the view, as in the overlay's frame.
			tabIndex={-1}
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
								<FileOverlayHostViewTab tabId={tabId}>
									<FileOverlayFrameStoreProvider>
										<div className={styles['content']} data-slot='file-overlay-panel-content'>
											<FileTabContent shownTab={tabId} />
										</div>
										<FileOverlayInfoRow shown={!compact} />
										{titleActions === null
											? null
											: createPortal(
													<FileTabTitleActions
														hostMenu={hostMenu}
														keysArea={keysArea}
														most={titleActionsMost}
														rowGroups={false}
														size={titleActionsSize}
														tabId={tabId}
													/>,
													titleActions,
												)}
									</FileOverlayFrameStoreProvider>
								</FileOverlayHostViewTab>
							</FileOverlayHostActionScope>
						</FileOverlayHostView>
					</FileTabHeldElsewhereContext.Provider>
				</>
			)}
		</div>
	);
}
