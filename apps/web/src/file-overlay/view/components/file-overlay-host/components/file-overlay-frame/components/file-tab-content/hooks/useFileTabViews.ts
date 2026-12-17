import { defineAction, noActionInput, type ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import { FILE_OVERLAY_MARKDOWN_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import type { FileView, FileViewKind } from '../../../../../../../../file-previews';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentViews } from '../../../contexts/file-overlay-frame-store';
import { FILE_VIEW_CATEGORIES } from '../constants/file-view-categories';

const COMPLETED: ActionResult<void> = { kind: 'completed' };

/**
 * The choice between the preview and the code of the active tab's file while the calling content, which
 * is `shown` of the two, is mounted: the switch in the title row, and VS Code's Toggle Preview, whose
 * key does the same. Null for content that shows one way.
 */
export function useFileTabViews(
	kind: FileViewKind,
	shown: FileView | null,
	showOther: () => void,
): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const toggle = useMemoizedFn(() => showOther());
	const run = useMemoizedFn(() => {
		actionRuntime.execute(FILE_OVERLAY_MARKDOWN_ACTION_IDS.togglePreview, undefined, {
			scope: actionScope,
			source: 'button',
		});
	});
	const offered = shown !== null;
	useEffect(() => {
		if (!offered) return undefined;
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: FILE_VIEW_CATEGORIES[kind],
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'markdown-preview',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: () => {
						toggle();
						return COMPLETED;
					},
				},
				id: FILE_OVERLAY_MARKDOWN_ACTION_IDS.togglePreview,
				input: noActionInput,
				title: markdownPreviewMessages.togglePreview,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, kind, offered, toggle]);
	useFileOverlayFrameContentViews(shown, run);
}
