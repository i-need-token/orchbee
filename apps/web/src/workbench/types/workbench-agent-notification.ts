interface WorkbenchAgentNotificationRequest {
	readonly body: string;
	readonly onActivate: () => void;
	readonly tag: string;
	readonly title: string;
}

/** A terminal Agent state the person has not seen, after the Workbench's delay. */
export interface WorkbenchAgentNotification {
	/**
	 * One exact Agent state, named as every Client of this computer names it, however it reads the
	 * Agent: `<presentation>\0<generation>:<host epoch>:<host terminal>\0<sequence>`. A Client
	 * notifies about it at most once, and on Desktop one Client of the computer does.
	 */
	readonly key: string;
	readonly notification: WorkbenchAgentNotificationRequest;
}

/** Owns notification preferences, permission and delivery. */
export interface WorkbenchAgentNotificationObserver {
	observeAgentNotification(notification: WorkbenchAgentNotification): unknown;
}
