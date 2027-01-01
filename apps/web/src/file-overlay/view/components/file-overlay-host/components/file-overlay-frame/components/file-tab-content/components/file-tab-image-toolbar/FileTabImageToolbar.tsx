import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';

import { imageZoomText, type ImagePreviewHandle } from '../../../../../../../../../../code-editor';
import { keepFrameKeys, type FrameKeysArea } from '../../../../../../../../../../floating-frame';
import { FILE_OVERLAY_IMAGE_ACTION_IDS } from '../../../../../../../../../file-overlay-actions';
import { useFileOverlayHostEditor } from '../../../../../../contexts/file-overlay-host-store';
import { OverlayChoice } from '../../../overlay-choice/OverlayChoice';
import styles from './FileTabImageToolbar.module.css';

interface FileTabImageToolbarProps {
	/** The image's count among those of its folder; null until the folder is read. */
	readonly count: number | null;
	/** The image preview; null while it turns to another image. */
	readonly handle: ImagePreviewHandle | null;
	/** The image's place among them, from 1. */
	readonly position: number;
	/** The pointer came to the row, whose steps then lead to what the folder has now. */
	readonly onPointerEnter: () => void;
}

const subscribeToNothing = (): (() => void) => () => undefined;

/** The view the image shows in: a Panel's, or the overlay's frame. */
const VIEW = '[data-slot="file-overlay-panel-view"], [data-slot="floating-frame"]';

/**
 * The row under an image: the previous and the next of its folder around the place the shown one has,
 * and how large it shows. The steps are left out where an image is the only one, and the zoom where
 * the file's content is no image. A press gives the keys to the image, also from elsewhere in its view,
 * so that the arrow keys go on from there.
 */
export function FileTabImageToolbar({
	count,
	handle,
	position,
	onPointerEnter,
}: FileTabImageToolbarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, reportActionOutcome, shortcutLabelForAction } =
		useFileOverlayHostEditor();
	const status = useSyncExternalStore(
		handle?.subscribeStatus ?? subscribeToNothing,
		() => handle?.status() ?? null,
	);
	// The scale of the image before it stays until the next one has its own.
	const [kept, setKept] = useState(status);
	if (status !== null && status !== kept) setKept(status);
	const image = (status ?? kept)?.image ?? null;
	const toolbar = useRef<HTMLDivElement>(null);
	const keysArea = useMemoizedFn(() => toolbar.current?.closest(VIEW) ?? null);
	const giveKeys = (event: MouseEvent<HTMLDivElement>): void => {
		// While the next image loads there is none to give them to: they stay where the view has them.
		if (handle === null) {
			keepFrameKeys(event, keysArea);
			return;
		}
		event.preventDefault();
		handle.focus();
	};
	const run = (command: keyof typeof FILE_OVERLAY_IMAGE_ACTION_IDS): void =>
		reportActionOutcome('button', () =>
			actionRuntime.execute(FILE_OVERLAY_IMAGE_ACTION_IDS[command], undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	return (
		<div
			aria-label={intl.formatMessage(codeEditorMessages.imageToolbar)}
			className={styles['root']}
			data-slot='file-tab-image-toolbar'
			ref={toolbar}
			role='toolbar'
			onMouseDown={giveKeys}
			onPointerEnter={onPointerEnter}
		>
			{count === null || count === 1 ? null : (
				<div className={styles['steps']}>
					<ImageToolbarButton
						disabled={position === 1}
						icon='arrow-left'
						keysArea={keysArea}
						label={intl.formatMessage(codeEditorMessages.imagePrevious)}
						shortcut='←'
						onPress={() => run('previous')}
					/>
					<span className={styles['position']}>
						{intl.formatMessage(codeEditorMessages.imagePosition, {
							count: intl.formatNumber(count),
							position: intl.formatNumber(position),
						})}
					</span>
					<ImageToolbarButton
						disabled={position === count}
						icon='arrow-right'
						keysArea={keysArea}
						label={intl.formatMessage(codeEditorMessages.imageNext)}
						shortcut='→'
						onPress={() => run('next')}
					/>
				</div>
			)}
			{image === null ? null : (
				<div className={styles['zoom']}>
					<ImageToolbarButton
						disabled={!image.zoomsOut}
						icon='zoom-out'
						keysArea={keysArea}
						label={intl.formatMessage(codeEditorMessages.imageZoomOut)}
						shortcut={shortcutLabelForAction(FILE_OVERLAY_IMAGE_ACTION_IDS.zoomOut)}
						onPress={() => run('zoomOut')}
					/>
					<span className={styles['factor']}>{imageZoomText(intl, image.factor)}</span>
					<ImageToolbarButton
						disabled={!image.zoomsIn}
						icon='zoom-in'
						keysArea={keysArea}
						label={intl.formatMessage(codeEditorMessages.imageZoomIn)}
						shortcut={shortcutLabelForAction(FILE_OVERLAY_IMAGE_ACTION_IDS.zoomIn)}
						onPress={() => run('zoomIn')}
					/>
					<OverlayChoice<'actualSize' | 'fit'>
						choices={[
							{
								choice: 'fit',
								label: intl.formatMessage(codeEditorMessages.imageFitChoice),
								name: intl.formatMessage(codeEditorMessages.imageFit),
							},
							{
								choice: 'actualSize',
								label: '1:1',
								name: intl.formatMessage(codeEditorMessages.imageActualSize),
							},
						]}
						chosen={chosenSize(image.scale)}
						keysArea={keysArea}
						label={intl.formatMessage(codeEditorMessages.imageZoomChoice)}
						size='icon-sm'
						slot='file-tab-image-size'
						onChoose={run}
					/>
				</div>
			)}
		</div>
	);
}

/** Which of the two sizes an image shows at; null for another scale. */
function chosenSize(scale: number | 'fit'): 'actualSize' | 'fit' | null {
	if (scale === 'fit') return 'fit';
	return scale === 1 ? 'actualSize' : null;
}

interface ImageToolbarButtonProps {
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly keysArea: FrameKeysArea;
	readonly label: string;
	readonly shortcut: string | undefined;
	readonly onPress: () => void;
}

function ImageToolbarButton({
	disabled,
	icon,
	keysArea,
	label,
	shortcut,
	onPress,
}: ImageToolbarButtonProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						disabled={disabled}
						size='icon-sm'
						variant='ghost'
						onClick={onPress}
						onMouseDown={(event) => keepFrameKeys(event, keysArea)}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent side='top'>
				{label}
				{shortcut === undefined ? null : <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
