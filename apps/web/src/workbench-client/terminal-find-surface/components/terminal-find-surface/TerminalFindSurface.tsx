import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type * as React from 'react';

import { FindBar } from '../../../../find-bar';
import { useTerminalFindSurface } from './hooks/useTerminalFindSurface';
import styles from './TerminalFindSurface.module.css';
import type { TerminalFindController } from '../../TerminalFindController';

export interface TerminalFindSurfaceProps {
	readonly controller: TerminalFindController;
	readonly onNext: () => void;
	readonly onPrevious: () => void;
	readonly platform: KeyboardShortcutPlatform;
	readonly restoreFocus: () => void;
}

/** A terminal's find: the find bar every content shares, floating over the terminal's corner. */
export function TerminalFindSurface(props: TerminalFindSurfaceProps): React.ReactNode {
	const view = useTerminalFindSurface(props);
	if (!view.snapshot.isOpen) return null;

	return (
		<div
			className={styles['root']}
			data-slot='terminal-find'
			// The terminal's menu, whose trigger holds this box, copies from and pastes into the terminal.
			onContextMenu={(event) => event.stopPropagation()}
			onKeyDown={view.onSurfaceKeyDown}
		>
			<FindBar
				close={{ label: view.closeLabel, run: view.onClose }}
				count={view.compactStatusText}
				field={{
					inputRef: view.inputReference,
					invalid: view.snapshot.searchErrorKind === 'invalid-query',
					onChange: view.onInputChange,
					onKeyDown: view.onInputKeyDown,
					placeholder: view.placeholder,
					value: view.snapshot.query,
				}}
				floating
				label={view.findLabel}
				message={
					view.messageStatusText === null
						? null
						: {
								text: view.messageStatusText,
								tone: view.snapshot.searchState === 'error' ? 'danger' : 'muted',
							}
				}
				next={{
					disabled: view.snapshot.resultCount === 0,
					label: view.nextLabel,
					run: view.onNext,
				}}
				onOptionsKeyDown={view.onOptionControlsKeyDown}
				options={[
					{
						glyph: 'Aa',
						keys: view.caseSensitiveKeyLabel,
						label: view.caseSensitiveLabel,
						onPressedChange: view.onCaseSensitiveChange,
						pressed: view.snapshot.caseSensitive,
					},
					{
						glyph: 'W',
						keys: view.wholeWordKeyLabel,
						label: view.wholeWordLabel,
						onPressedChange: view.onWholeWordChange,
						pressed: view.snapshot.wholeWord,
					},
					{
						glyph: '.*',
						keys: view.regexKeyLabel,
						label: view.regexLabel,
						onPressedChange: view.onRegexChange,
						pressed: view.snapshot.regex,
					},
				]}
				previous={{
					disabled: view.snapshot.resultCount === 0,
					label: view.previousLabel,
					run: view.onPrevious,
				}}
				state={view.snapshot.searchState}
				status={{ id: view.statusId, text: view.statusText }}
				tooltipSide='bottom'
			/>
		</div>
	);
}
