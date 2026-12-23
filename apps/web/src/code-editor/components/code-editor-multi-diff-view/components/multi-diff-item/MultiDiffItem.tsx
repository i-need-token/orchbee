import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

import { ColumnSash } from '../../../../../column-sash';
import type { CodeEditorDiffOptions } from '../../../../code-editor-diff-options';
import type { CodeEditorMultiDiffAction } from '../../../../code-editor-multi-diff-handle';
import type {
	CodeEditorTextDocument,
	CodeEditorTextDocumentState,
} from '../../../../CodeEditorTextDocument';
import { keepKeys } from '../../../../keepKeys';
import type { editor } from '../../../../monaco-entry';
import { CodeEditorDocumentPlaceholder } from '../../../code-editor-document-placeholder/CodeEditorDocumentPlaceholder';
import { DiffWhitespaceHint } from '../../../diff-whitespace-hint/DiffWhitespaceHint';
import { MULTI_DIFF_PLACEHOLDER_HEIGHT } from '../../constants/multi-diff-geometry';
import type { MultiDiffController, MultiDiffEntry } from '../../MultiDiffController';
import { MultiDiffBinaryFile } from './components/multi-diff-binary-file/MultiDiffBinaryFile';
import styles from './MultiDiffItem.module.css';
import { useMultiDiffItemEditor, type MultiDiffEditorRuntime } from './useMultiDiffItemEditor';

type DocumentState = CodeEditorTextDocumentState<editor.ITextModel>;

interface MultiDiffSide {
	readonly document: CodeEditorTextDocument<editor.ITextModel>;
	readonly state: DocumentState;
}

interface MultiDiffItemProps {
	readonly actions: readonly CodeEditorMultiDiffAction[];
	readonly controller: MultiDiffController;
	/** Opens the diff of the file listed under `key` by itself. */
	readonly onOpenDiff: (key: string) => void;
	readonly onShowWhitespace: () => void;
	readonly options: CodeEditorDiffOptions;
	readonly runtime: MultiDiffEditorRuntime;
	readonly slot: number;
	readonly unsavedKeys: ReadonlySet<string>;
}

/** The letters VS Code's header gives a file; one that changed in place has none. */
const STATUS_LETTERS: Readonly<Record<MultiDiffEntry['status'], string | null>> = {
	added: 'A',
	deleted: 'D',
	modified: null,
	renamed: 'R',
};

const subscribeToNothing = (): (() => void) => () => undefined;
const readNothing = (): null => null;

/** The side whose placeholder shows in place of the diff, left first, as in the diff view. */
function refusingSide(
	original: MultiDiffSide | null,
	modified: MultiDiffSide | null,
): { readonly document: MultiDiffSide['document']; readonly state: DocumentState } | null {
	if (original === null || modified === null) return null;
	if (original.state.kind === 'loading' || original.state.kind === 'text') return modified;
	return original;
}

/**
 * One slot of the multi-diff's pool: the file it shows under a header that collapses it, marks its
 * unsaved edits and ends with the file's actions, with the file's diff, or the placeholder of the side
 * that does not read as text, left first. A slot that shows no file stays mounted and hidden, keeping
 * its editor for the next file.
 */
export function MultiDiffItem({
	actions,
	controller,
	onOpenDiff,
	onShowWhitespace,
	options,
	runtime,
	slot,
	unsavedKeys,
}: MultiDiffItemProps): ReactNode {
	const intl = useOrchbeeIntl();
	const shown = useSyncExternalStore(controller.subscribe, () => controller.slot(slot));
	const itemReference = useRef<HTMLDivElement>(null);
	const headerReference = useRef<HTMLButtonElement>(null);
	const binaryReference = useRef<HTMLElement | null>(null);
	const splitOrigin = useRef(0);
	const bodyReference = useRef<HTMLDivElement>(null);
	const hostReference = useRef<HTMLDivElement>(null);
	const entry = shown?.entry ?? null;
	const collapsed = shown?.collapsed ?? false;
	const original = shown?.sides?.original ?? null;
	const modified = shown?.sides?.modified ?? null;
	const originalState: DocumentState | null = useSyncExternalStore(
		original?.subscribe ?? subscribeToNothing,
		original?.getState ?? readNothing,
	);
	const modifiedState: DocumentState | null = useSyncExternalStore(
		modified?.subscribe ?? subscribeToNothing,
		modified?.getState ?? readNothing,
	);
	const sides =
		originalState?.kind === 'text' && modifiedState?.kind === 'text'
			? { modified: modifiedState.model, original: originalState.model }
			: null;
	const refusing = refusingSide(
		original === null || originalState === null
			? null
			: { document: original, state: originalState },
		modified === null || modifiedState === null
			? null
			: { document: modified, state: modifiedState },
	);
	const placeholder = sides === null && refusing !== null && refusing.state.kind !== 'text';
	const fileKey = entry?.key ?? null;
	useLayoutEffect(() => {
		controller.setSlotElement(slot, itemReference.current);
		return () => controller.setSlotElement(slot, null);
	}, [controller, slot]);
	// Ahead of the editor's own Effects, whose cleanup takes the collapsing diff out with the keys in it.
	useLayoutEffect(() => {
		const body = bodyReference.current;
		const header = headerReference.current;
		return () => {
			const next = controller.slot(slot);
			if (next?.entry.key !== fileKey || next.collapsed !== true) return;
			// The keys in a diff that collapses, as Collapse All Diffs does, stay with its file.
			if (body?.contains(body.ownerDocument.activeElement) === true) {
				header?.focus({ preventScroll: true });
			}
		};
	}, [collapsed, controller, fileKey, slot]);
	const { editor: created, splitStart } = useMultiDiffItemEditor({
		controller,
		fileKey,
		host: hostReference,
		name: entry?.name ?? '',
		options,
		readOnly: modified?.writable !== true,
		runtime,
		sides,
		slot,
		splitRatio: shown?.splitRatio,
	});
	// A placeholder has its fixed height; a loading file keeps its estimate until it reads.
	const settledPlaceholder = placeholder && refusing?.state.kind !== 'loading';
	useLayoutEffect(() => {
		if (fileKey !== null && !collapsed && settledPlaceholder) {
			controller.setContentHeight(fileKey, MULTI_DIFF_PLACEHOLDER_HEIGHT);
		}
	}, [collapsed, controller, fileKey, settledPlaceholder]);
	const diffless = collapsed || settledPlaceholder;
	useLayoutEffect(() => {
		if (fileKey === null || !diffless) return undefined;
		controller.setSlotHeader(slot, {
			collapsed,
			focus: () => {
				const target = collapsed ? null : binaryReference.current;
				(target ?? headerReference.current)?.focus({ preventScroll: true });
			},
			key: fileKey,
		});
		return () => controller.setSlotHeader(slot, null);
	}, [collapsed, controller, diffless, fileKey, slot]);
	const status = entry === null ? null : STATUS_LETTERS[entry.status];
	const renamedFrom = entry?.renamedFrom ?? null;

	return (
		<div
			className={styles['item']}
			data-slot='code-editor-multi-diff-item'
			hidden={shown === null}
			ref={itemReference}
			style={{
				'--ob-comp-code-editor-multi-diff-frame-height': `${shown?.frameHeight ?? 0}px`,
				'--ob-comp-code-editor-multi-diff-item-height': `${shown?.height ?? 0}px`,
				'--ob-comp-code-editor-multi-diff-item-start': `${shown?.top ?? 0}px`,
			}}
		>
			<div className={styles['frame']}>
				<div className={styles['header']}>
					<button
						aria-expanded={!collapsed}
						className={styles['toggle']}
						onClick={() => {
							if (fileKey === null) return;
							controller.focused(fileKey);
							controller.toggle(fileKey);
						}}
						onFocus={() => {
							if (fileKey !== null) controller.focused(fileKey);
						}}
						ref={headerReference}
						type='button'
					>
						<span className={styles['twistie']} data-open={collapsed ? undefined : ''}>
							<ProductIcon name='chevron-right' size='disclosure' />
						</span>
						{entry === null ? null : (
							<>
								<FileIcon name={entry.name} path={entry.path} />
								<span
									className={styles['name']}
									data-struck-through={entry.status === 'deleted' ? '' : undefined}
								>
									{entry.name}
								</span>
								{unsavedKeys.has(entry.key) ? (
									<span
										aria-label={intl.formatMessage(codeEditorMessages.multiDiffUnsaved)}
										className={styles['unsaved']}
										role='img'
									>
										<ProductIcon name='unsaved' />
									</span>
								) : null}
								<span className={styles['description']}>{entry.description}</span>
								{status === null ? null : (
									<span className={styles['status']} data-status={entry.status}>
										{status}
									</span>
								)}
							</>
						)}
						{renamedFrom === null ? null : (
							<>
								<FileIcon name={renamedFrom.name} path={renamedFrom.path} />
								<span className={styles['name']} data-struck-through=''>
									{renamedFrom.name}
								</span>
								<span className={styles['description']}>{renamedFrom.description}</span>
							</>
						)}
					</button>
					<div className={styles['actions']}>
						{actions.map(({ icon, id, label, run }) => (
							<Tooltip key={id}>
								<TooltipTrigger
									render={
										<Button
											aria-label={label}
											onClick={() => {
												if (fileKey === null) return;
												run(fileKey, controller.currentSelection(fileKey));
											}}
											onMouseDown={keepKeys}
											size='icon-xs'
											variant='ghost'
										/>
									}
								>
									<ProductIcon name={icon} />
								</TooltipTrigger>
								<TooltipContent align='end' side='bottom'>
									{label}
								</TooltipContent>
							</Tooltip>
						))}
					</div>
				</div>
				<div className={styles['body']} hidden={collapsed} ref={bodyReference}>
					<div className={styles['editor']} hidden={sides === null} ref={hostReference} />
					{created === null ? null : (
						<DiffWhitespaceHint
							differences={created.differences}
							instance={created.instance}
							runtime={runtime}
							onShow={onShowWhitespace}
						/>
					)}
					{sides === null || splitStart === null || shown === null ? null : (
						<div
							className={styles['split']}
							style={{ '--ob-comp-code-editor-multi-diff-split-start': `${splitStart}px` }}
						>
							<ColumnSash
								onDrag={(offset) => {
									if (shown.width <= 0) return;
									const start = splitOrigin.current + offset;
									controller.setSplitRatio(shown.entry.key, start / shown.width);
								}}
								onDragStart={() => {
									splitOrigin.current = splitStart;
								}}
								onReset={() => controller.setSplitRatio(shown.entry.key, undefined)}
							/>
						</div>
					)}
					{placeholder && refusing !== null && entry !== null ? (
						refusing.state.kind === 'binary' ? (
							<MultiDiffBinaryFile
								key={entry.key}
								ref={(element) => {
									binaryReference.current = element;
								}}
								onOpenDiff={
									entry.status === 'modified' || entry.status === 'renamed'
										? () => onOpenDiff(entry.key)
										: null
								}
							/>
						) : (
							<CodeEditorDocumentPlaceholder
								compared
								document={refusing.document}
								name={entry.name}
								state={refusing.state}
							/>
						)
					) : null}
				</div>
			</div>
		</div>
	);
}
