export type WorkbenchProjectFolderAcquisitionFailureCode =
	| 'busy'
	| 'control-unavailable'
	| 'dialog-failed'
	| 'validation-failed';

export type WorkbenchProjectFolderAcquisitionResult =
	| { readonly kind: 'cancelled' }
	| { readonly code: WorkbenchProjectFolderAcquisitionFailureCode; readonly kind: 'failed' }
	| { readonly kind: 'selected'; readonly path: string };

export interface WorkbenchProjectFolderAcquisition {
	selectExistingFolder(): Promise<WorkbenchProjectFolderAcquisitionResult>;
}
