import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { MermaidImage } from '../../../../../mermaid-diagram';
import { DiagramLightbox } from '../diagram-lightbox/DiagramLightbox';
import styles from './DiagramToolbar.module.css';
import { useDiagramActions } from './hooks/useDiagramActions';

interface DiagramToolbarProps {
	readonly image: MermaidImage;
	/** The diagram's accessible name. */
	readonly label: string;
	/** The diagram's Mermaid code. */
	readonly source: string;
}

/**
 * The buttons in the corner of a drawn diagram, as a code block's copy button stands in its corner:
 * one shows the diagram large, one copies its code, and one opens a menu that copies or saves its
 * picture. Beside them, how the last of these went.
 */
export function DiagramToolbar({ image, label, source }: DiagramToolbarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { copyCode, copyImage, outcome, saveImage } = useDiagramActions(source, image);
	const [enlarged, setEnlarged] = useState(false);
	const enlarge = intl.formatMessage(markdownPreviewMessages.diagramEnlarge);
	const copy = intl.formatMessage(markdownPreviewMessages.diagramCopyCode);
	const more = intl.formatMessage(markdownPreviewMessages.diagramMoreActions);
	let said = '';
	if (outcome === 'code-copied' || outcome === 'copied') {
		said = intl.formatMessage(markdownPreviewMessages.diagramCopied);
	} else if (outcome === 'copy-failed') {
		said = intl.formatMessage(markdownPreviewMessages.diagramCopyFailed);
	} else if (outcome === 'save-failed') {
		said = intl.formatMessage(markdownPreviewMessages.diagramSaveFailed);
	}
	const failed = outcome === 'copy-failed' || outcome === 'save-failed';
	const shown = outcome !== null && outcome !== 'code-copied';
	return (
		<div className={styles['root']} data-saying={outcome === null ? undefined : ''}>
			<span
				className={styles['status']}
				data-failed={failed ? '' : undefined}
				data-shown={shown ? '' : undefined}
				role='status'
			>
				{said}
			</span>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={enlarge}
							size='icon-xs'
							variant='ghost'
							onClick={() => setEnlarged(true)}
						/>
					}
				>
					<ProductIcon name='screen-full' />
				</TooltipTrigger>
				<TooltipContent>{enlarge}</TooltipContent>
			</Tooltip>
			<Tooltip>
				<TooltipTrigger
					render={<Button aria-label={copy} size='icon-xs' variant='ghost' onClick={copyCode} />}
				>
					<ProductIcon name={outcome === 'code-copied' ? 'check' : 'copy'} />
				</TooltipTrigger>
				<TooltipContent>{copy}</TooltipContent>
			</Tooltip>
			<DropdownMenu>
				<Tooltip>
					<TooltipTrigger
						render={
							<DropdownMenuTrigger
								render={<Button aria-label={more} size='icon-xs' variant='ghost' />}
							/>
						}
					>
						<ProductIcon name='ellipsis' />
					</TooltipTrigger>
					<TooltipContent>{more}</TooltipContent>
				</Tooltip>
				<DropdownMenuContent align='end' aria-label={more}>
					<DropdownMenuItem onClick={copyImage}>
						<ProductIcon name='copy' size='menu-leading' />
						{intl.formatMessage(markdownPreviewMessages.diagramCopyImage)}
					</DropdownMenuItem>
					<DropdownMenuItem onClick={saveImage}>
						<ProductIcon name='save' size='menu-leading' />
						{intl.formatMessage(markdownPreviewMessages.diagramSaveImage)}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<DiagramLightbox image={image} label={label} open={enlarged} onOpenChange={setEnlarged} />
		</div>
	);
}
