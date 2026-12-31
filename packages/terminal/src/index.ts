/**
 * Source-neutral client surface for terminals whose authoritative VT state lives in Terminal Host.
 */

export { ProjectedHistoryPhase, ProjectedTerminal, ProjectedTerminalPhase } from './projected';
export type {
	ProjectedBrokerFailure,
	ProjectedFrameResult,
	ProjectedHistoryPhaseValue,
	ProjectedPasteResult,
	ProjectedPasteReview,
	ProjectedPasteSource,
	ProjectedRowsResult,
	ProjectedTerminalActionContext,
	ProjectedTerminalActionContextRequest,
	ProjectedTerminalCommand,
	ProjectedTerminalCommandPort,
	ProjectedTerminalErrorEvent,
	ProjectedTerminalFileLinkHover,
	ProjectedTerminalFileLinkProbe,
	ProjectedTerminalFileLinkTarget,
	ProjectedTerminalFrameTelemetry,
	ProjectedTerminalHistoryPosition,
	ProjectedTerminalImagePaste,
	ProjectedTerminalImagePasteKey,
	ProjectedTerminalInputCapability,
	ProjectedTerminalInputCapabilityUpdateResult,
	ProjectedTerminalInjectedInput,
	ProjectedTerminalInjectedInputReadiness,
	ProjectedTerminalInjectedInputResult,
	ProjectedTerminalInjectedKeyModifiers,
	ProjectedTerminalLabels,
	ProjectedTerminalLinkAction,
	ProjectedTerminalLinkOpenRequest,
	ProjectedTerminalMetadata,
	ProjectedTerminalOptions,
	ProjectedTerminalPhaseValue,
	ProjectedTerminalPresentationSnapshot,
	ProjectedTerminalSelectionCopyEvent,
	ProjectedTerminalSelectionCopyResult,
	ProjectedTerminalSelectionPoint,
	ProjectedTerminalSelectionRange,
	ProjectedTerminalSideEffectResult,
	ProjectedTerminalThemePreparationResult,
	ProjectedTerminalThemeReadinessResult,
} from './projected';

export { TerminalBufferRowDetail } from './buffer-rows';
export type {
	BufferRowsResult,
	TerminalBufferCellMapping,
	TerminalBufferRenderCell,
	TerminalBufferRow,
	TerminalBufferRowDetail as TerminalBufferRowDetailValue,
	TerminalBufferRowReader,
	TerminalBufferRows,
	TerminalBufferRowsRequest,
	TerminalBufferRowsSnapshot,
} from './buffer-rows';

export type {
	ProjectedSearchWorkerFactory,
	ProjectedTerminalSearchEvent,
	TerminalSearchMatch,
	TerminalSearchOptions,
} from './search';

export {
	DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION,
	normalizeTerminalPresentationConfiguration,
} from './presentation-configuration';

export {
	orchbeeTerminalColorTheme,
	resolveTerminalColorTheme,
	terminalColorThemeAnsi,
	terminalColorThemes,
} from './color-themes';
export type {
	TerminalAnsiColors,
	TerminalColorTheme,
	TerminalColorThemePolarity,
} from './color-themes';
export type {
	TerminalPresentationConfiguration,
	TerminalPresentationConfigurationUpdateResult,
	TerminalPresentationConfigurationValidationResult,
} from './presentation-configuration';

export type {
	RendererFrameReason,
	RendererFrameTelemetry,
	RendererHealthEvent,
	TerminalThemeOverlayPresentation,
} from './rendering';
export type {
	FontMetricModifier,
	FontMetricModifiers,
	FontWeight,
	ITheme,
	PaddingBalance,
	RendererOptions,
	TerminalDefaultColorOverride,
} from './types';

export type { IDisposable, IEvent } from './EventEmitter';
export type { TerminalOpenTarget } from './terminal-contracts';
export type { TerminalHint, TerminalHintChoiceResult, TerminalHintKind } from './terminal-hints';
export { normalizePermittedExternalTerminalUrl } from './normalizePermittedExternalTerminalUrl';

export { measureMountedTerminalGeometry } from './measureMountedTerminalGeometry';
export type { MountedTerminalGeometryOptions } from './measureMountedTerminalGeometry';

export {
	DEFAULT_TERMINAL_INPUT_CONFIGURATION,
	isTerminalOptionAsAltMode,
	TerminalOptionAsAltMode,
} from './input-configuration';
export type { TerminalInputConfiguration } from './input-configuration';

export {
	DEFAULT_TERMINAL_INTERACTION_CONFIGURATION,
	DEFAULT_TERMINAL_INTERACTION_CONFIGURATION_SOURCE,
	normalizeTerminalInteractionConfiguration,
} from './interaction-configuration';
export type {
	TerminalInteractionConfiguration,
	TerminalInteractionConfigurationSource,
	TerminalInteractionConfigurationValidationResult,
} from './interaction-configuration';

export {
	beginHistoryScrollbarDrag,
	HISTORY_SCROLLBAR_FADE_DELAY_MS,
	projectHistoryScrollbar,
	resolveHistoryScrollbarDrag,
} from './history-scrollbar';
export type { HistoryScrollbarDrag, HistoryScrollbarProjection } from './history-scrollbar';
