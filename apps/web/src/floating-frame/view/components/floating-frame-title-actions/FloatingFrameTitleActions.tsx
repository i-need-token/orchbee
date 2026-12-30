import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode, Ref } from 'react';

import type { FloatingFrameClose } from '../../floating-frame-contract';
import { TitleActionButton } from '../title-action-button/TitleActionButton';
import styles from './FloatingFrameTitleActions.module.css';

interface FloatingFrameTitleActionsProps {
	/** The title actions of what the frame shows; absent where they are drawn into `contentActions`. */
	readonly children?: ReactNode;
	readonly close: FloatingFrameClose;
	/** The place of the title actions of what the frame shows, for what draws them there itself. */
	readonly contentActions?: Ref<HTMLDivElement> | undefined;
	/** Moves what the frame holds into the layout; absent where none of it can go there. */
	readonly dock?: { readonly label: string; readonly run: () => void } | undefined;
	/**
	 * Moves the Tab in front alone into a row of the layout; absent where none goes there, or where
	 * `dock` puts it there already.
	 */
	readonly dockTab?: { readonly label: string; readonly run: () => void } | undefined;
	/** Whether the frame covers the whole width, so that Restore shows in place of Expand. */
	readonly full: boolean;
	/** Shrinks the frame to picture-in-picture, which a click shows again at the same place and size. */
	readonly onShrink: () => void;
	/** Covers the whole width, or goes back to what the frame covered before. */
	readonly onToggleFull: () => void;
	/** The keys that run it, as its tooltip shows them. */
	readonly toggleFullShortcut: string | undefined;
}

/**
 * The end of a floating frame's row. As VS Code's editor title, it has the title actions of what the
 * frame shows, then, past a divider, the frame's own, as VS Code's modal editor ends with them: the
 * moves into the layout, of the Tab in front and of all it holds, Picture in Picture, Expand, or
 * Restore while the frame covers the whole width, then Close, which closes everything it holds.
 */
export function FloatingFrameTitleActions({
	children,
	close,
	contentActions,
	dock,
	dockTab,
	full,
	onShrink,
	onToggleFull,
	toggleFullShortcut,
}: FloatingFrameTitleActionsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='floating-frame-title-actions'>
			<div className={styles['contentActions']} ref={contentActions}>
				{children}
			</div>
			<div className={styles['frameActions']} data-tab-row-fixed='end'>
				{dockTab === undefined ? null : (
					<TitleActionButton
						icon='layout'
						label={dockTab.label}
						shortcut={undefined}
						size='icon-sm'
						slot='floating-frame-dock-tab'
						onPress={dockTab.run}
					/>
				)}
				{dock === undefined ? null : (
					<TitleActionButton
						icon='panels'
						label={dock.label}
						shortcut={undefined}
						size='icon-sm'
						slot='floating-frame-dock'
						onPress={dock.run}
					/>
				)}
				<TitleActionButton
					icon='picture-in-picture'
					label={intl.formatMessage(workbenchMessages.floatingWindowPictureInPicture)}
					shortcut={undefined}
					size='icon-sm'
					slot='floating-frame-shrink'
					onPress={onShrink}
				/>
				<TitleActionButton
					icon={full ? 'screen-normal' : 'screen-full'}
					label={intl.formatMessage(
						full ? workbenchMessages.floatingWindowRestore : workbenchMessages.floatingWindowExpand,
					)}
					shortcut={toggleFullShortcut}
					size='icon-sm'
					slot='floating-frame-toggle-full'
					onPress={onToggleFull}
				/>
				<TitleActionButton
					icon='close'
					label={close.label}
					shortcut={close.shortcut}
					size='icon-sm'
					slot='floating-frame-close'
					onPress={close.run}
				/>
			</div>
		</div>
	);
}
