//! The native host of the Client's terminal interface, which lives in `orchbee-tui`: the Workbench
//! Client's composition, Session activation, the Client Connection's transport and the lanes behind
//! the interface's ports, the inherited terminal, and Agent and machine workflows. The `orchbee`
//! binary owns process entry, command-line grammar, and the terminal shell loop; this crate never
//! depends on them.

// The platform-neutral modules live in `orchbee-tui`; these imports keep their `crate::` paths.
use orchbee_tui::{
    action_menu, agent_board, agent_notifications, agent_provider, client_actions, client_version,
    client_view, environment_marker, graphics_surface_port, host_appearance, host_graphics,
    localization, machine_add, machine_address, machine_capacity, machine_change, machine_color,
    machine_host_read, machine_login, machine_overview, machine_picker, machine_port,
    machine_question, machine_refusal, machine_settings, machine_status, machine_updates, machines,
    native_settings, one_time_hint, pane_canvas, remembered_answers, session_capabilities,
    shell_step, startup_directory, terminal_buffer_text, terminal_copy,
    terminal_grapheme_admission, terminal_graphics, terminal_host_appearance, terminal_input,
    terminal_links, terminal_notification, terminal_pointer_admission, terminal_projection,
    terminal_text, terminal_viewport, time, tui_capabilities, tui_hit_map, tui_layout, tui_render,
    tui_theme, update_status, versioned_records, workbench_port, workbench_projection,
    workbench_state, worktree_destination,
};
#[cfg(any(test, feature = "test-support"))]
use orchbee_tui::{terminal_events, tui_composition, tui_pointer};

mod agent_runtime;
mod agent_start;
mod background_thread;
mod desktop_machines;
mod host_capabilities;
mod independent_popup;
mod local_activation;
mod local_client;
mod machine_agents;
mod machine_credentials;
mod machine_discovery;
mod machine_lent;
mod machine_observation;
mod machine_retry;
mod machine_settings_exchange;
mod machine_spaces;
mod machine_ssh;
mod machine_ssh_config;
mod machine_store;
mod notifications;
mod read_only_view;
mod release_update;
mod runtime_records;
mod runtime_text;
mod startup_preference;
mod startup_status;
mod system_appearance;
mod terminal_content;
mod terminal_copy_query;
mod terminal_device;
mod terminal_lifecycle;
mod terminal_link_activation;
mod termination_signal;
mod tui_graphics;
mod ui_wakeup;
#[cfg(windows)]
mod windows_console_input;
#[cfg(windows)]
mod windows_signal;
mod workbench_client;

/// The surface the `orchbee` application consumes, grouped by the top-level module that owns each
/// item. A nested module appears only where an owner's children export the same names. Every
/// other item stays inside its private implementation module.
pub mod application {
    // module-layer: composition
    pub mod agent_provider {
        pub use crate::agent_provider::{
            CANONICAL_IDS, ProviderChoice, choice, choices, executable, integration_id,
            popularity_rank, product_name, reported_label, startable,
        };
    }

    pub mod agent_runtime {
        pub use crate::agent_runtime::{AgentObservationRead, SendVerdict, wait_backoff};

        pub mod processes {
            pub use crate::agent_runtime::processes::{
                Foreground, InputRefusal, Selection, ServerIdentity, filetime_utc, foreground,
                input_provider, interpret, program_name, provider, readable_command,
            };
        }

        pub mod startup {
            pub use crate::agent_runtime::startup::{AdmissionError, obap_identity};

            pub mod binding {
                pub use crate::agent_runtime::startup::binding::{Binding, TerminalError};
            }

            pub mod observation {
                pub use crate::agent_runtime::startup::observation::{Error, read};
            }

            pub mod processes {
                pub use crate::agent_runtime::startup::processes::{
                    Error, HostFailure, Observation, attach, read, read_attached,
                };
            }

            pub mod send {
                pub use crate::agent_runtime::startup::send::{
                    Error, InputFailure, Receipt, prompt_records, submit, verdict,
                };
            }

            pub mod snapshot {
                pub use crate::agent_runtime::startup::snapshot::{Error, read};
            }

            pub mod typed_command {
                pub use crate::agent_runtime::startup::typed_command::ended;
            }
        }
    }

    pub mod agent_start {
        pub use crate::agent_start::{
            ExchangeFailure, Failure, Report, Request, ReservationState, StartFailure, Submission,
            Target, Verdict, command_valid, look_up_editions, run_on_client, shell_is_idle,
            step_deadline,
        };
    }

    pub mod background_thread {
        pub use crate::background_thread::{BackgroundThread, EXIT_BUDGET};
    }

    pub mod client_view {
        pub use crate::client_view::{
            Bindings, ClientView, KeyCode, KeyKind, Modifiers, Notice, Overlay, SidebarSurface,
            format_configuration_binding,
        };
        pub mod sessions {
            pub use crate::client_view::sessions::{
                Agent, AgentOpening, Answer, Machine, Request, Row, RowState, Switcher,
            };
        }
        pub mod sidebar_rows {
            pub use crate::client_actions::RowEndPart;
            pub use crate::client_view::sidebar_rows::RowEnd;
        }
    }

    pub mod environment_marker {
        pub use crate::environment_marker::{EnvironmentMarker, MarkedEnvironment};
    }

    pub mod host_appearance {
        pub use crate::host_appearance::HostAppearance;
    }

    pub mod local_activation {
        pub use crate::local_activation::restart_cohort_directory;
        pub use crate::local_activation::{
            ActivationCause, ActivationFailure, Rejoined, StartedSession, StartupFailure,
            activate_local_session, check_deadline, in_remote_node, pause, prepared_runtime_base,
            refusal, rejoin_local_session, runtime_base_unstarted, runtime_location,
            selected_session_name, target_session_name,
        };
        pub use crate::local_activation::{
            activate_named_session, activate_switched_session, inside_selected_session,
            inside_session_named, reselect_session, select_session, session_client_endpoint,
        };
        pub use crate::startup_status::{RefusedVersions, ServerSpawnFailure};
    }

    pub mod local_client {
        pub use crate::client_version::CLIENT_VERSION;
        pub use crate::local_client::agent::{
            AgentExchangeError, AgentExchangeFailure, AgentReadOperation,
        };
        pub use crate::local_client::cancellation::{Cancellation, OwnedCancellation};
        /// A stream a promoted connection holds open, such as the page host's inbox.
        pub use crate::local_client::multiplex::{StreamEvent, Subscription};
        pub use crate::local_client::workbench::area_command::{
            WorkbenchAreaCommandCommit, WorkbenchAreaCommandNotSubmitted,
            WorkbenchAreaCommandOutcomeUnknownReason, WorkbenchAreaCommandPrecommit,
            WorkbenchAreaCommandRequest, WorkbenchAreaCommandSubmission,
        };
        pub use crate::local_client::workbench::client_view::ClientViewExchangeError;
        pub use crate::local_client::workbench::creation::{CreationRequest, CreationSubmission};
        pub use crate::local_client::workbench::label_rename::{
            WorkbenchLabelRenameNotSubmitted, WorkbenchLabelRenameOutcomeUnknownReason,
            WorkbenchLabelRenamePrecommit, WorkbenchLabelRenameRequest,
            WorkbenchLabelRenameSubmission,
        };
        pub use crate::local_client::workbench::launch_profile::{
            LaunchProfileMutationNotSubmitted, LaunchProfileOutcomeUnknownReason,
            WorkbenchLaunchProfileCreateRequest, WorkbenchLaunchProfileDeleteRequest,
            WorkbenchLaunchProfileMutationPrecommit, WorkbenchLaunchProfileMutationSubmission,
        };
        pub use crate::local_client::workbench::machine_change::MachineChangeRequest;
        pub use crate::local_client::workbench::metadata_exchange::MetadataExchangeReason;
        pub use crate::local_client::workbench::panel_close::{
            WorkbenchPanelCloseAccepted, WorkbenchPanelCloseFailure,
            WorkbenchPanelCloseNotSubmitted, WorkbenchPanelClosePrecommit,
            WorkbenchPanelCloseRequest, WorkbenchPanelCloseSubmission,
        };
        pub use crate::local_client::workbench::panel_placement::{
            WorkbenchPanelPlacementCommit, WorkbenchPanelPlacementNotSubmitted,
            WorkbenchPanelPlacementOutcomeUnknownReason, WorkbenchPanelPlacementPrecommit,
            WorkbenchPanelPlacementRequest, WorkbenchPanelPlacementSubmission,
        };
        pub use crate::local_client::workbench::panel_relocate::{
            WorkbenchPanelRelocateCommit, WorkbenchPanelRelocateNotSubmitted,
            WorkbenchPanelRelocateOutcomeUnknownReason, WorkbenchPanelRelocatePrecommit,
            WorkbenchPanelRelocateRequest, WorkbenchPanelRelocateSubmission,
        };
        pub use crate::local_client::workbench::panel_split::{
            WorkbenchPanelSplitCommit, WorkbenchPanelSplitNotSubmitted,
            WorkbenchPanelSplitOutcomeUnknownReason, WorkbenchPanelSplitPrecommit,
            WorkbenchPanelSplitRequest, WorkbenchPanelSplitSubmission,
        };
        pub use crate::local_client::workbench::web_command::{
            WorkbenchWebCommandCommit, WorkbenchWebCommandNotSubmitted,
            WorkbenchWebCommandOutcomeUnknownReason, WorkbenchWebCommandPrecommit,
            WorkbenchWebCommandRequest, WorkbenchWebCommandSubmission,
        };
        pub use crate::local_client::workbench::workspace_launch::{
            WorkspaceLaunchRequest, WorkspaceLaunchSubmission,
        };
        pub use crate::local_client::workbench::workspace_setup::{
            WorkbenchSetupCommit, WorkbenchSetupNotSubmitted, WorkbenchSetupOutcomeUnknownReason,
            WorkbenchSetupPrecommit, WorkbenchSetupRequest, WorkbenchSetupSubmission,
        };
        pub use crate::local_client::workbench::worktree_query::WorktreeQueryError;
        pub use crate::local_client::workbench::{
            LaunchProfileCatalogReadError, LaunchProfileCatalogReadFailure, ProcessesExchangeError,
            SnapshotReadError, SnapshotReadFailure, TerminalRuntimeReadError,
            WorkbenchTabCloseAccepted, WorkbenchTabCloseFailure, WorkbenchTabCloseNotSubmitted,
            WorkbenchTabClosePrecommit, WorkbenchTabCloseRequest,
            WorkbenchTabCloseResumeSubmission, WorkbenchTabCloseSubmission,
            WorkbenchTabCreateCommit, WorkbenchTabCreateNotSubmitted,
            WorkbenchTabCreateOutcomeUnknownReason, WorkbenchTabCreatePrecommit,
            WorkbenchTabCreateRequest, WorkbenchTabCreateSubmission, WorkbenchTabMoveCommit,
            WorkbenchTabMoveNotSubmitted, WorkbenchTabMoveOutcomeUnknownReason,
            WorkbenchTabMovePrecommit, WorkbenchTabMoveRequest, WorkbenchTabMoveSubmission,
            WorkbenchWorkspaceCloseAccepted, WorkbenchWorkspaceCloseFailure,
            WorkbenchWorkspaceCloseNotSubmitted, WorkbenchWorkspaceClosePrecommit,
            WorkbenchWorkspaceCloseReadError, WorkbenchWorkspaceCloseRequest,
            WorkbenchWorkspaceCloseResumeSubmission, WorkbenchWorkspaceCloseSubmission,
            WorktreeListReadError, WorktreeListReadFailure, WorktreeRemovalFactsReadError,
        };
        pub use crate::local_client::{
            LocalClient, LocalClientConnectError, LocalClientOrigin, LocalOperationClock,
            OutcomeUnknownReason, SubmissionError, client_offer, exchange_wake_fault,
            exchange_wake_ready,
        };
    }

    pub mod localization {
        pub use crate::localization::{Locale, MachineQuestion, locale_source, select_locale};
        pub use crate::runtime_text::RuntimeText;
    }

    pub mod machine_add {
        pub use crate::machine_add::{Proposal, Stage};
    }

    pub mod machine_address {
        pub use crate::machine_address::{
            Address, AddressError, LeftOut, options_line, parse, reached, shown,
        };
    }

    pub mod machine_agents {
        pub use crate::machine_agents::{
            Collector, StateCheckpoint, Target, confirm, read, read_last_heard_at, read_states_at,
            verify,
        };
    }

    pub mod machine_capacity {
        pub use crate::machine_capacity::{UNKNOWN, gigabytes, held, summary};
    }

    pub mod machine_change {
        pub use crate::machine_change::{Answer, Facts, LeftIntent, LeftList, Question};
    }

    pub mod machine_refusal {
        pub use crate::machine_refusal::Refusal;
    }

    pub mod desktop_machines {
        pub use crate::desktop_machines::{DesktopMachines, Intent, parse_intent, parse_locale};
    }

    pub mod machine_lent {
        pub use crate::machine_lent::{RECLAIM, Readings};
    }

    pub mod machine_settings {
        pub use crate::machine_settings::{Facts, Lent, Request};
    }

    pub mod machine_settings_exchange {
        pub use crate::machine_settings_exchange::{Carried, Exchange};
    }

    pub mod machine_credentials {
        pub use crate::machine_credentials::{
            Deleted, Failure, Item, Secret, Store, readable_label,
        };
        pub use crate::remembered_answers::{Remembering, SecretKind};
    }

    pub mod machine_discovery {
        pub use crate::machine_discovery::{Connection, Discovery, same_endpoint};
        pub use crate::machine_overview::{Context, display_label};
    }

    pub mod machine_observation {
        pub use crate::machine_observation::{Source, snapshot};
    }

    pub mod machine_question {
        pub use crate::machine_question::{
            PROMPT_LINE_CHARACTERS, PROMPT_LINES, attributed, changed_key, classify, prompt_text,
            shown_lines,
        };
    }

    pub mod machine_picker {
        pub use crate::machine_picker::{Choice, SelectionOrigin, SelectionScope};
    }

    pub mod machine_retry {
        pub use crate::machine_retry::Backoff;
    }

    pub mod machine_spaces {
        pub use crate::machine_spaces::{Collector, read_git_of, read_metadata, read_with_git};
    }

    pub mod machine_status {
        pub use crate::machine_status::{Action, Explanation, Facts, Line, Unreachable};
    }
    pub mod machine_ssh {
        pub use crate::machine_ssh::{
            DISK_FULL, INSTALL_FEED, INSTALL_SCRIPTS, PLATFORM_UNSUPPORTED, PROGRAM_NOT_FOUND,
            READY, RemoteAnswer, RemoteInstall, STAND_IN, Version, carrier_command, copy_program,
            copy_rest, executable, link_program, local_copy, remembering, reported, version,
        };
    }

    pub mod machines {
        pub use crate::machine_color::{MachineColor, Preset};
        pub use crate::machine_store::{Store, hub_target, new_profile_id, still_saved};
        pub use crate::machine_updates::RemoteInstall;
        pub use crate::machines::{
            Catalog, Connection, Draft, Edit, Error, LOCAL, Profile, ProfileId, default_label,
            named, names_this_computer, valid_label, valid_target,
        };
    }

    pub mod notifications {
        pub use crate::notifications::system::{SystemNotifications, sound};
    }

    pub mod one_time_hint {
        pub use crate::one_time_hint::OneTimeHint;
    }

    pub mod release_update {
        pub use crate::release_update::{
            ClientGenerations, Departure, Launcher, RELAUNCH_STATUS, UpdateDeparture, Updater,
            depart, holds_back_own_version, server_moves_itself,
        };
        pub use crate::update_status::UpdateSwitch;
    }

    pub mod shell_step {
        pub use crate::shell_step::{
            Chrome, Departure, DispatchTiming, FrameHost, FrameTiming, LoopFailure,
            ResizableBackend, ShellStep, StepHost, ViewportSource, to_area,
        };
    }

    pub mod system_appearance {
        pub use crate::system_appearance::system_fallback;
    }

    pub mod terminal_content {
        pub use crate::terminal_content::{reported_directory, runs_here};
    }

    pub mod terminal_copy {
        pub use crate::terminal_copy::{
            CopyError, CopyMotion, CopySearchCase, CopySearchDirection, CopySearchResult,
            TerminalTextPoint, TerminalTextRange, read_motion_with, search,
        };
    }

    pub mod terminal_device {
        pub use crate::terminal_device::{
            InheritedTerminal, TerminalAdmissionError, WindowDimensions,
        };
    }

    pub mod terminal_host_appearance {
        pub use crate::terminal_host_appearance::Query;
    }

    pub mod terminal_input {
        pub use crate::terminal_input::{
            DecodedItem, DecodedKind, DispatchOutcome, InputDispatcher, LegacyDecoder, ModeRequest,
            MouseAction, MouseButton, MouseEvent, PaneEncode, PaneMouseEvent,
            PointerCaptureRequest, TerminalInputPort, TerminalObservation,
            UnavailableTerminalInputPort, encode_cursor_arrows, encode_pane_report,
        };
    }

    pub mod terminal_lifecycle {
        pub use crate::terminal_lifecycle::{
            InheritedTerminalModes, PointerTrackingLevel, SYNCHRONIZED_UPDATE_BEGIN,
            SYNCHRONIZED_UPDATE_END, SynchronizedUpdateLease, TerminalModeGuard, TerminalModes,
            write_ansi_command,
        };
    }

    pub mod terminal_link_activation {
        pub use crate::terminal_link_activation::{Activation, Error, Guard, SnapshotMember};

        pub mod context {
            pub use crate::terminal_link_activation::context::{fence_member, observe};
        }

        pub mod plugin {
            pub use crate::terminal_link_activation::plugin::{
                Invocation, Preflight, Selection, select, submit,
            };
        }
    }

    pub mod terminal_links {
        pub use crate::terminal_links::{LinkRead, ResolvedLink, explicit_url, resolve};
    }

    pub mod terminal_projection {
        pub use crate::terminal_projection::TerminalProjection;
    }

    pub mod terminal_text {
        pub use crate::terminal_text::{
            display_width, escape, is_forbidden_terminal_scalar, quoted, sanitize_terminal_symbol,
            truncate_display, unquoted,
        };
    }

    pub mod terminal_title {
        pub use crate::localization::{conversation_name, display_name, program_name};
        pub use orchbee_workbench_protocol::strip_terminal_title as stripped;
    }

    pub mod terminal_viewport {
        pub use crate::terminal_viewport::{
            TerminalViewport, ViewportEffect, ViewportNav, ViewportReadRejection, ViewportStep,
            ViewportSurface, ViewportWindow, ViewportWindowFailure, decode_history_changed,
            decode_viewport_window,
        };
    }

    pub mod termination_signal {
        pub use crate::termination_signal::{TerminationSignal, TerminationSource};
    }

    pub mod tui_capabilities {
        #[cfg(not(windows))]
        pub use crate::host_capabilities::Unsupported;
        pub use crate::host_capabilities::admission::{
            available, desktop_session, for_host, host_prints_unparsed_queries, remote_login,
            require,
        };
        pub use crate::tui_capabilities::{Capabilities, Capability};
    }

    pub mod tui_graphics {
        pub use crate::tui_graphics::Surface;
    }

    pub mod tui_layout {
        pub use crate::tui_layout::{
            PaneFrame, ResizeProjection, active_pane_area, native_terminal_area,
            project_shell_areas, terminal_geometry,
        };
    }

    pub mod tui_pointer {
        pub use crate::tui_hit_map::HitMapBuilder;
    }

    pub mod tui_render {
        pub use crate::tui_render::render_terminal_shell_with_resize;
    }

    pub mod tui_theme {
        pub use crate::tui_theme::{
            HostColorEnvironment, Theme, ThemeName, cursor_style, resolve_color_level,
        };
    }

    #[cfg(windows)]
    pub mod windows_signal {
        pub use crate::windows_signal::ControlInterrupt;
    }

    pub mod workbench_client {
        pub use crate::workbench_client::{
            ClientContextLocation, ClientContextTarget, ClientMemberTarget, ClientStartupTarget,
            ContextNavigationAdmission, DisplayPhase, DrawReceipt, NavigationHold,
            RetainedFrameBank, ShellSurface, StartupDirectory, TerminalStatus, UiWakeup,
            WorkbenchClient, WorkbenchClientView, rejoin_local, start, start_local, start_target,
        };
    }

    pub mod worktree_destination {
        pub use crate::worktree_destination::destination;
    }
}

/// Fixtures and scenario runners the application's tests reach, mirroring the owning module
/// paths. Production builds never compile them.
#[cfg(any(test, feature = "test-support"))]
pub mod test_support {
    pub mod agent_runtime {

        pub mod startup {

            pub mod send {
                pub use crate::agent_runtime::startup::send::{Context, ReceiptTestAccess};
            }
        }
    }

    pub mod agent_start {
        pub use crate::agent_start::{DeliveryDisposition, ReportFixture};
    }

    pub mod client_view {
        pub use crate::client_view::{
            ClientAction, ClientActionDisposition, ClientKey, ClientViewTestAccess, KeyEvent,
            PrefixInput, SidebarSurface,
        };
    }

    pub mod local_client {
        pub use crate::local_client::{wake_fault_io, wake_ready_io};

        pub mod handshake {
            pub use crate::local_client::test_support::handshake::{
                answer_offer, answer_offer_without_capabilities, answer_query, expect_hello, offer,
                opens_with_query, read_offer, refuse,
            };
        }

        pub mod multiplex_peer {
            pub use crate::local_client::test_support::multiplex_peer::Peer;
        }

        pub mod server {
            pub use crate::local_client::test_support::server::FakeServer;
        }
    }

    pub mod localization {
        pub use crate::localization::{LocaleTestAccess, ShellTextTestAccess};
    }

    pub mod machine_agents {
        pub use crate::machine_agents::test_support::{checkpoint, fixture, physical, row};
        pub use crate::machine_agents::{
            Checkpoint, RowTestAccess, TargetTestAccess, state_checkpoint,
        };
        pub use orchbee_tui::machine_agents::Observation;
    }

    pub mod machine_discovery {
        pub use crate::machine_discovery::DiscoveryTestAccess;
        pub use crate::machine_overview::Observation;
    }

    pub mod machine_picker {
        pub use crate::machine_picker::{
            PickerAction, PickerSourceTestAccess, PickerTestAccess, Selection, SidebarTarget,
        };
    }

    pub mod notifications {
        pub use orchbee_tui::workbench_client::notification_available as available;
    }

    pub mod shell_step {
        pub use crate::shell_step::{
            DividerPresentation, DividerPreview, draw_measured_surface, observe_surface_geometry,
            popup_surface_area, render_divider, synchronize_viewport,
        };
    }

    pub mod terminal_device {
        #[cfg(windows)]
        pub use crate::terminal_device::InheritedTerminalTestAccess;
    }

    pub mod terminal_events {
        pub use crate::terminal_events::DecodedItemTestAccess;
    }

    pub mod terminal_graphics {
        pub use crate::terminal_graphics::{
            Facts, FactsTestAccess, Probe, Query, QueryFixture, Reply,
        };
    }

    pub mod terminal_host_appearance {
        pub use crate::host_appearance::HostAppearance;
    }

    pub mod terminal_input {
        pub use crate::terminal_input::{
            CloseDecision, HostReply, PaneAdmission, PaneInput, PointerFrameFacts, PointerPane,
            PointerProbe, PointerSelectionIntent, PointerTab, SurfaceAction, SurfaceInput,
            TerminalInputUnavailable,
        };
        pub use crate::workbench_client::input::{
            PointerFrameFactsFixture, PointerPaneFixture, PointerPaneTestAccess,
            PointerProbeFixture, PointerProbeTestAccess, PointerTabFixture,
        };
    }

    pub mod terminal_lifecycle {
        pub use crate::terminal_lifecycle::test_support::{
            FailingOrderedWireWriter, FakeTerminalModes, OrderedWire, OrderedWireModes,
            OrderedWireWriter, lock_panic_hook_tests, synchronized_update_lease,
        };
        pub use crate::terminal_lifecycle::{
            SynchronizedUpdateLeaseTestAccess, TerminalModeGuardTestAccess,
        };

        pub mod graphics {
            pub use crate::terminal_lifecycle::graphics::{ImageLeaseTestAccess, delete};
        }
    }

    pub mod terminal_link_activation {

        pub mod plugin {
            pub use crate::terminal_link_activation::plugin::{
                SelectionTestAccess, select_entries,
            };
        }
    }

    pub mod terminal_links {
        pub use crate::terminal_links::{LinkRegion, ResolvedLinkTestAccess};
    }

    pub mod terminal_pointer_admission {
        pub use crate::terminal_pointer_admission::{
            Capability, HostReply, ModeReportState, Probe, ProbeTestAccess, Query,
        };
    }

    pub mod terminal_text {
        pub use crate::terminal_text::{display_width, truncate_display};
    }

    pub mod termination_signal {
        #[cfg(unix)]
        pub use crate::termination_signal::arm_install_fault;
    }

    pub mod tui_composition {
        pub use crate::tui_composition::{CaptureClaims, WorkbenchCaptureOwner};
    }

    pub mod tui_graphics {
        pub use crate::tui_graphics::SurfaceTestAccess;
    }

    pub mod tui_layout {
        pub use crate::tui_layout::{DividerDrag, DrawnSidebarWidth, ViewportTier};
        pub use crate::tui_layout::{
            DividerDragTestAccess, DividerSource, DividerSourceFixture, DrawnDivider,
            DrawnDividerFixture, DrawnDividerTestAccess, DrawnSidebarWidthTestAccess,
            ShellAreasTestAccess, SidebarAreaTestAccess, SidebarWidth,
        };
    }

    pub mod tui_pointer {
        pub use crate::tui_hit_map::{
            HitLayer, HitMapBuilder, HitMapBuilderTestAccess, HitTarget, InteractionAvailability,
            InteractionSpec, InteractionSpecTestAccess, InteractionTarget, PrimaryContract,
            ProjectedPointer,
        };
        pub use crate::tui_pointer::{
            MotionObservability, PointerOutcome, PointerState, PointerStateTestAccess,
        };
    }

    pub mod tui_render {
        pub use crate::tui_render::render_terminal_cells;

        pub mod test_capture {
            pub use crate::tui_render::test_capture::capture_screen;
        }
    }

    pub mod tui_theme {
        pub use crate::tui_theme::{ColorLevel, GlyphSetTestAccess, Role, ThemeTestAccess};
    }

    pub mod workbench_client {
        pub use crate::workbench_client::test_support::{
            RenameServer, SettingsFrameSource, TestResult,
            a_candidate_previews_on_the_whole_page_without_runtime_effects,
            a_change_made_elsewhere_shows_on_the_open_page_at_once,
            actual_native_shell_places_confirmed_pixels_inside_one_frame_and_clears_under_a_board,
            covering_client_owner_uses_confirmed_appearance_until_settings_returns,
            dispatch_close_input, fixture_geometry, interactive_close_server, native_client,
            native_workbench_client, spin, spin_with_draw,
        };
        pub use crate::workbench_client::{
            CaptureContext, CloseConfirmationToken, InputAction, WorkbenchClientViewTestAccess,
            WorkspaceCloseToken,
        };
        pub use orchbee_tui::workbench_client::PaneGraphicsCanvas;

        pub mod state {
            pub use crate::workbench_state::{
                AttachmentKey, AttachmentKeyTestAccess, PaneKey, PaneKeyTestAccess, PaneRef,
                PaneRefTestAccess,
            };
        }
    }
}
