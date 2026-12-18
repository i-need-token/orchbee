import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useRef, type ReactNode, type RefObject } from 'react';

import styles from './AddMenu.module.css';

interface AddMenuProps {
	/** Which files the Agent takes with a message: images, other files, or both; null for none. */
	readonly files: 'files' | 'images' | 'both' | null;
	/** Takes the files the person picked for the next message. */
	readonly onFiles: (files: readonly File[]) => void;
	/** Starts naming a file of the folder where the caret is; null where the Agent takes no mention. */
	readonly onMention: (() => void) | null;
	/**
	 * Shows the system's dialog for the person to pick any files of the Agent's computer, which the
	 * message names by their paths; null where it cannot show.
	 */
	readonly onPick: (() => void) | null;
	readonly disabled: boolean;
	/** Where the keys go once a way is taken, as the person goes on writing the message. */
	readonly focusAfter: RefObject<HTMLElement | null>;
}

/** What one entry of the menu says and does. */
interface AddEntry {
	readonly icon: ProductIconName;
	readonly label: string;
	readonly run: () => void;
}

const messages = agentConversationComposerMessages;

/**
 * The "＋" at the start of the input box's controls: what else a message can hold besides what is
 * typed, for those who do not paste, drop or type `@`. It adds the files the Agent takes, picked from
 * the computer, or any files of the Agent's computer for the message to name by their paths, and
 * starts naming a file of the folder. With one way only, the button takes it at once, its tooltip
 * naming it; with none, there is no button.
 */
export function AddMenu({
	disabled,
	files,
	focusAfter,
	onFiles,
	onMention,
	onPick,
}: AddMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const picker = useRef<HTMLInputElement>(null);
	// Whether the menu closes on a way taken, which leaves the keys to the box rather than the button.
	const took = useRef(false);
	const entries: AddEntry[] = [];
	if (onPick !== null) {
		entries.push({ icon: 'files', label: intl.formatMessage(messages.addFiles), run: onPick });
	}
	if (files !== null) {
		let label = messages.addFiles;
		if (files === 'images') label = messages.addImages;
		else if (files === 'both') label = messages.addImagesOrFiles;
		entries.push({
			icon: 'files',
			label: intl.formatMessage(label),
			run: () => picker.current?.click(),
		});
	}
	if (onMention !== null) {
		entries.push({
			icon: 'go-to-file',
			label: intl.formatMessage(messages.mentionFile),
			run: onMention,
		});
	}
	const [only] = entries;
	if (only === undefined) return null;
	const add = intl.formatMessage(messages.add);
	const input =
		files === null ? null : (
			<input
				ref={picker}
				hidden
				multiple
				accept={files === 'images' ? 'image/*' : undefined}
				type='file'
				onChange={(event) => {
					const picked = [...(event.currentTarget.files ?? [])];
					// The same file picked again is another pick.
					event.currentTarget.value = '';
					if (picked.length > 0) onFiles(picked);
				}}
			/>
		);
	if (entries.length === 1) {
		return (
			<>
				<Tooltip>
					<TooltipTrigger
						render={
							<button
								aria-label={only.label}
								className={styles['trigger']}
								disabled={disabled}
								type='button'
								onClick={only.run}
							/>
						}
					>
						<ProductIcon name='add' />
					</TooltipTrigger>
					<TooltipContent>{only.label}</TooltipContent>
				</Tooltip>
				{input}
			</>
		);
	}
	return (
		<>
			<DropdownMenu>
				<Tooltip>
					<TooltipTrigger
						render={
							<DropdownMenuTrigger
								render={
									<button
										aria-label={add}
										className={styles['trigger']}
										disabled={disabled}
										type='button'
									/>
								}
							/>
						}
					>
						<ProductIcon name='add' />
					</TooltipTrigger>
					<TooltipContent>{add}</TooltipContent>
				</Tooltip>
				<DropdownMenuContent
					aria-label={add}
					finalFocus={() => {
						const to = took.current ? focusAfter.current : null;
						took.current = false;
						return to ?? true;
					}}
					side='top'
				>
					{entries.map((entry) => (
						<DropdownMenuItem
							key={entry.label}
							onClick={() => {
								took.current = true;
								entry.run();
							}}
						>
							<ProductIcon name={entry.icon} size='menu-leading' />
							{entry.label}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
			{input}
		</>
	);
}
