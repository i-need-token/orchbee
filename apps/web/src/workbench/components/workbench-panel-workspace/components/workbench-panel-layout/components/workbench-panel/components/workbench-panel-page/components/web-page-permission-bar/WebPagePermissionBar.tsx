import { useOrchbeeIntl, webPageMessages, type MessageDescriptor } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import type {
	WorkbenchWebPagePermission,
	WorkbenchWebPageState,
	WorkbenchWebPages,
} from '../../../../../../../../../../types/workbench-web-pages';
import { describeWebPageSite } from '../../describeWebPageSite';
import styles from './WebPagePermissionBar.module.css';

interface WebPagePermissionBarProps {
	readonly contentId: string;
	/** The machine a page on another one reaches the network through. */
	readonly machine: string | undefined;
	readonly pages: WorkbenchWebPages;
	readonly prompts: WorkbenchWebPageState['permissionPrompts'];
}

const QUESTIONS: Readonly<Record<WorkbenchWebPagePermission, MessageDescriptor>> = {
	camera: webPageMessages.permissionCamera,
	'camera-microphone': webPageMessages.permissionCameraMicrophone,
	'clipboard-read': webPageMessages.permissionClipboardRead,
	geolocation: webPageMessages.permissionGeolocation,
	microphone: webPageMessages.permissionMicrophone,
	notifications: webPageMessages.permissionNotifications,
};

/**
 * What a page and its popup ask the person while the page shows, one line each above the page as a
 * browser's permission bar: which site asks for what, Block, and Allow, which holds for this page
 * and site until the page opens again.
 */
export function WebPagePermissionBar({
	contentId,
	machine,
	pages,
	prompts,
}: WebPagePermissionBarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='web-page-permission-bar'>
			{prompts.map((prompt) => (
				<div className={styles['prompt']} key={prompt.promptId} role='group'>
					<ProductIcon name='info' />
					<span className={styles['question']}>
						{intl.formatMessage(QUESTIONS[prompt.permission], {
							site: describeWebPageSite(intl, prompt.origin, machine),
						})}
					</span>
					<Button
						size='xs'
						variant='outline'
						onClick={() => pages.answerPermission(contentId, prompt.promptId, false)}
					>
						{intl.formatMessage(webPageMessages.permissionBlock)}
					</Button>
					<Button
						size='xs'
						variant='default'
						onClick={() => pages.answerPermission(contentId, prompt.promptId, true)}
					>
						{intl.formatMessage(webPageMessages.permissionAllow)}
					</Button>
				</div>
			))}
		</div>
	);
}
