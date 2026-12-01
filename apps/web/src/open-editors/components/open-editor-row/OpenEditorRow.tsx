import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import {
	fileTabDescription,
	fileTabFile,
	fileTabIcon,
	fileTabName,
	fileTabNotes,
	fileTabPath,
	fileTabTooltip,
	isReadonlyFileTab,
	splitFileTabPath,
	useFileGitDecoration,
	type FileOverlayGitDecorations,
	type FileOverlayPlace,
} from '../../../file-overlay';
import { VirtualTreeRowAction } from '../../../virtual-tree';
import type { OpenEditor } from '../../model/OpenEditorsList';
import type { OpenEditorsHost } from '../../types/open-editors-host';
import styles from './OpenEditorRow.module.css';

interface OpenEditorRowProps {
	/** Git's decorations of the Workspace's files; null while there are none. */
	readonly decorations: FileOverlayGitDecorations | null;
	readonly editor: OpenEditor;
	/** Whether the row has the list's focus, which shows its button as hovering does. */
	readonly focused: boolean;
	/** Whether the pointer is over the row. */
	readonly hovered: boolean;
	readonly keys: OpenEditorsHost['keys'];
	/** Where the Workspace's files are; null while it is not known. */
	readonly place: FileOverlayPlace | null;
	/** Whether the tab, or a file it lists, has unsaved edits. */
	readonly unsaved: boolean;
	/** Closes the tab, or unpins a sticky one. */
	readonly onAct: (editor: OpenEditor) => void;
}

/** The glyph in the place of the row's button until the pointer is over the row. */
function restIconOf(sticky: boolean, unsaved: boolean): 'pin-unsaved' | 'unsaved' | undefined {
	if (!unsaved) return undefined;
	return sticky ? 'pin-unsaved' : 'unsaved';
}

/**
 * One tab as VS Code's Open Editors shows it: the button that closes it or unpins a sticky one, its
 * icon, its name and its file's folder, a preview's in italics. Git colors the label and adds its
 * letter, a file gone from disk is struck through, and a lock marks what cannot be edited, as on the
 * tab itself. The dot of unsaved edits stands in the button's place until the pointer is over the row.
 */
export function OpenEditorRow({
	decorations,
	editor,
	focused,
	hovered,
	keys,
	place,
	unsaved,
	onAct,
}: OpenEditorRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { preview, sticky, tab } = editor;
	const { deleted, input } = tab;
	const path = fileTabPath(input);
	const { name: fileName } = splitFileTabPath(path);
	const name = fileTabName(tab, fileName, intl);
	const description = fileTabDescription(tab, place);
	const icon = fileTabIcon(input);
	const git = useFileGitDecoration(decorations, fileTabFile(input)?.resource.path ?? null);
	const readonly = isReadonlyFileTab(input);
	const action = intl.formatMessage(
		sticky ? fileOverlayMessages.unpinEditor : fileOverlayMessages.closeEditor,
	);
	const key = sticky ? keys.unpin : keys.close;
	return (
		<span
			className={styles['root']}
			data-deleted={deleted ? '' : undefined}
			data-git-color={git?.color ?? undefined}
			data-preview={preview ? '' : undefined}
		>
			{/* VS Code's name of the row, which the screen reader reads in place of what shows. */}
			<span className={styles['spoken']}>
				{description === '' ? name : `${name}, ${description}`}
			</span>
			<span className={styles['action']}>
				{/* A sticky tab always shows its pin, and an unsaved one its dot. */}
				{hovered || focused || sticky || unsaved ? (
					<VirtualTreeRowAction
						icon={sticky ? 'pin' : 'close'}
						label={key === undefined ? action : `${action} (${key})`}
						restIcon={restIconOf(sticky, unsaved)}
						onRun={() => onAct(editor)}
					/>
				) : null}
			</span>
			<span
				aria-hidden='true'
				className={styles['label']}
				data-tree-hover={[
					fileTabTooltip(tab, name, intl),
					...fileTabNotes({ deleted, git, readonly }, intl),
				].join(' • ')}
			>
				{icon === null ? <FileIcon name={fileName} path={path} /> : <ProductIcon name={icon} />}
				<span className={styles['name']}>{name}</span>
				{description === '' ? null : <span className={styles['description']}>{description}</span>}
				<span className={styles['marks']}>
					{git === null || git.letter === '' ? null : <span>{git.letter}</span>}
					{readonly ? <ProductIcon name='lock-small' /> : null}
				</span>
			</span>
		</span>
	);
}
