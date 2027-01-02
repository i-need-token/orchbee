//! Native Client composition and invocation dispatch for CLI operations and retained-terminal
//! TUI sessions. Feature owners define command and interaction semantics; Server and Worker
//! retain shared Workbench authority and physical terminal execution.

mod agent_integrations;
mod agent_projection;
mod cli;
mod cli_outcome;
mod cli_text;
mod diagnostic_events;
mod help;
mod hex;
mod invocation;
mod local_startup;
mod native_path;
mod presentation;
mod relaunch;
mod release_store;
mod session_control;
mod startup_wait;
mod tui_backend;
mod tui_shell;

use orchbee_workbench_client::application::agent_provider;
use orchbee_workbench_client::application::agent_runtime;
use orchbee_workbench_client::application::agent_start;
use orchbee_workbench_client::application::background_thread;
use orchbee_workbench_client::application::client_view;
use orchbee_workbench_client::application::desktop_machines;
use orchbee_workbench_client::application::environment_marker;
use orchbee_workbench_client::application::host_appearance;
use orchbee_workbench_client::application::local_activation;
use orchbee_workbench_client::application::local_client;
use orchbee_workbench_client::application::localization;
use orchbee_workbench_client::application::machine_agents;
use orchbee_workbench_client::application::machine_change;
use orchbee_workbench_client::application::machine_discovery;
use orchbee_workbench_client::application::machine_observation;
use orchbee_workbench_client::application::machine_picker;
use orchbee_workbench_client::application::machine_refusal;
use orchbee_workbench_client::application::machine_settings;
use orchbee_workbench_client::application::machine_settings_exchange;
use orchbee_workbench_client::application::machine_spaces;
use orchbee_workbench_client::application::machines;
use orchbee_workbench_client::application::notifications;
use orchbee_workbench_client::application::one_time_hint;
use orchbee_workbench_client::application::release_update;
use orchbee_workbench_client::application::shell_step;
use orchbee_workbench_client::application::system_appearance;
use orchbee_workbench_client::application::terminal_content;
use orchbee_workbench_client::application::terminal_copy;
use orchbee_workbench_client::application::terminal_device;
use orchbee_workbench_client::application::terminal_host_appearance;
use orchbee_workbench_client::application::terminal_input;
use orchbee_workbench_client::application::terminal_lifecycle;
use orchbee_workbench_client::application::terminal_projection;
use orchbee_workbench_client::application::terminal_text;
use orchbee_workbench_client::application::terminal_title;
use orchbee_workbench_client::application::terminal_viewport;
use orchbee_workbench_client::application::termination_signal;
use orchbee_workbench_client::application::tui_capabilities;
use orchbee_workbench_client::application::tui_graphics;
use orchbee_workbench_client::application::tui_layout;
use orchbee_workbench_client::application::tui_theme;
#[cfg(windows)]
use orchbee_workbench_client::application::windows_signal;
use orchbee_workbench_client::application::workbench_client;
use orchbee_workbench_client::application::worktree_destination;
use std::{
    env,
    io::{self, Write},
    process::ExitCode,
};

use invocation::{Invocation, parse_selected_request};
use localization::{Locale, RuntimeText, select_locale};
use presentation::present;

// Keep the additive shell integration seam type-checked without making it an invocation route.
#[cfg(any(unix, windows))]
const _: fn(localization::Locale, bool) -> Result<(), tui_shell::TuiFailure> = tui_shell::run;

/// Whether a request reads or writes the data root, so its layout must be admitted first. Help,
/// the version, the skill text, completion, schemas, the default settings template, the release
/// store's install and completion, the window installer, and the Client-failure helper read no
/// file in it.
fn opens_data_root(request: &invocation::Request) -> bool {
    !matches!(
        request,
        invocation::Request::Version
            | invocation::Request::RootHelp
            | invocation::Request::Help(_)
            | invocation::Request::Skill(_)
            | invocation::Request::Withheld(_)
            | invocation::Request::DefaultConfig
            | invocation::Request::Completion(_)
            | invocation::Request::SchemaExport { .. }
            | invocation::Request::Install { .. }
            | invocation::Request::CompleteInstall { .. }
            | invocation::Request::InstallerWindow
            | invocation::Request::TendWindowStore
            | invocation::Request::RecordClientFailure { .. }
    )
}

/// Whether a request is a helper another program starts and reads, which keeps its own answer when
/// the environment names no data root: the machine hub and its remote link, Desktop Main's helpers,
/// the Server's automatic update and check, and the uninstall a platform uninstaller runs.
fn answers_another_program(request: &invocation::Request) -> bool {
    matches!(
        request,
        invocation::Request::MachineHub
            | invocation::Request::MachineHubState
            | invocation::Request::MachineHubHold
            | invocation::Request::MachineLink
            | invocation::Request::DesktopMachines
            | invocation::Request::DesktopSessions
            | invocation::Request::DesktopPages
            | invocation::Request::InstallOnOpening
            | invocation::Request::CreateWindowFolder
            | invocation::Request::StarHint { .. }
            | invocation::Request::AutomaticUpdate
            | invocation::Request::AutomaticCheck
            | invocation::Request::InstallerUninstall { .. }
    )
}

fn main() -> ExitCode {
    // `ssh` starts the askpass helper with a prompt for its one argument, never a command line.
    if let Some(status) = cli::machines::askpass::run_if_selected() {
        return status;
    }
    // Win32-OpenSSH may give the link helper an elevated token; the helper relaunches itself with
    // a standard one before anything reads Orchbee state.
    #[cfg(windows)]
    if let Some(status) = cli::machines::link::admit_rights() {
        return status;
    }
    let selected = parse_selected_request(env::args_os().skip(1));
    if let Ok(selected) = &selected
        && let Some(output) = cli::invocation_route::offline_default_config(&selected.request)
    {
        // The canonical template is locale-neutral. Keep this sole offline route ahead of every
        // environment read, including locale selection.
        return emit(output, Locale::EnUs);
    }
    let locale = select_locale(
        |name| env::var_os(name),
        orchbee_local_runtime::read_windows_display_language,
    );
    if let Ok(selected) = &selected
        && let Err(failure) = cli::invocation_route::admit(selected)
    {
        return emit(
            cli::failure_output(failure, selected.format, locale),
            locale,
        );
    }
    let format = selected.as_ref().ok().and_then(|selected| selected.format);
    let parsed = selected.map(cli::invocation_route::prepare);
    if parsed
        .as_ref()
        .is_ok_and(|request| opens_data_root(request) && !answers_another_program(request))
        && let Some(refusal) = cli::data_root_variable_refusal(format, locale)
    {
        return emit(refusal, locale);
    }
    if parsed.as_ref().is_ok_and(opens_data_root)
        && let Some(refusal) = cli::data_root_layout_refusal(format, locale)
    {
        return emit(refusal, locale);
    }
    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    if let Ok(invocation::Request::Tui { mouse }) = &parsed {
        diagnostic_events::tui_started();
        let start = local_startup::TuiStart::Opening;
        let outcome = relaunch::run_tui(|| local_startup::run(start, locale, *mouse));
        diagnostic_events::tui_exited(&outcome);
        return emit(relaunch::tui_output(&outcome, locale), locale);
    }
    // A command that reads the data root speaks the language the person configured. The TUI
    // applies that setting itself, over the locale its System choice stands for; usage failures
    // and offline answers read no settings.
    let locale = if parsed.as_ref().is_ok_and(opens_data_root) {
        configured_locale(locale)
    } else {
        locale
    };
    emit(
        match parsed {
            Err(failure) => cli::parse_failure(failure, locale),
            Ok(invocation::Request::Tui { .. }) => {
                cli::process_result(present(Ok(Invocation::Tui), locale), locale)
            }
            Ok(invocation::Request::MachineHub) => cli::machines::hub::serve(locale),
            Ok(invocation::Request::MachineHubState) => cli::machines::hub::print_state(locale),
            Ok(invocation::Request::MachineHubHold) => cli::machines::hub::hold(locale),
            Ok(invocation::Request::MachineLink) => cli::machines::link::serve(locale),
            Ok(invocation::Request::DesktopMachines) => cli::machines::desktop::serve(locale),
            Ok(invocation::Request::DesktopSessions) => cli::named_sessions::desktop::serve(),
            Ok(invocation::Request::DesktopPages) => cli::browser::desktop::serve(),
            Ok(invocation::Request::AgentInterface { target, intent }) => {
                cli::agent_interface::run(&target, &intent, locale)
            }
            Ok(invocation::Request::Machine { command, format }) => {
                cli::machines::run(&command, format, locale)
            }
            Ok(invocation::Request::Lent { command, format }) => {
                cli::lent::run(command, format, locale)
            }
            Ok(invocation::Request::Browser { command, format }) => {
                cli::browser::run(&command, format, locale)
            }
            Ok(invocation::Request::Port { command, format }) => {
                cli::ports::run_port(&command, format, locale)
            }
            Ok(invocation::Request::Process { command, format }) => {
                cli::ports::run_process(&command, format, locale)
            }
            Ok(invocation::Request::Version) => {
                cli::process_result(present(Ok(Invocation::Version), locale), locale)
            }
            Ok(invocation::Request::RootHelp) => cli::root_help(locale),
            Ok(invocation::Request::Help(topic)) => cli::help(topic, locale),
            Ok(invocation::Request::Skill(page)) => cli::guide::print(page, locale),
            // Admission refuses a withheld surface before dispatch; this keeps the same answer.
            Ok(invocation::Request::Withheld(feature)) => {
                cli::failure_output(cli::invocation_route::withheld(feature), None, locale)
            }
            Ok(invocation::Request::DefaultConfig) => cli::default_config(locale),
            Ok(invocation::Request::Completion(shell)) => cli::completion(shell, locale),
            Ok(invocation::Request::TerminalClear { target, format }) => {
                cli::clear_terminal(&target, format, locale)
            }
            Ok(invocation::Request::TerminalAttach { command }) => {
                cli::terminal_attach(&command, locale)
            }
            Ok(invocation::Request::TerminalControl { command }) => {
                cli::terminal_control(&command, locale)
            }
            Ok(invocation::Request::TerminalObserve { command }) => {
                cli::terminal_observe(&command, locale)
            }
            Ok(invocation::Request::ClientQuery {
                command,
                client,
                format,
            }) => cli::workbench_query::run(&command, Some(&client), None, format, locale),
            Ok(invocation::Request::Query { command, format }) => {
                cli::query(command, format, locale)
            }
            Ok(invocation::Request::NarrowedList {
                command,
                client,
                format,
                machine,
            }) => cli::narrowed_list(command, client.as_ref(), format, &machine, locale),
            Ok(invocation::Request::Mutation { command, format }) => {
                cli::mutation(command, format, locale)
            }
            Ok(invocation::Request::PanelTerminalCreation { command, format }) => {
                cli::panel_terminal_creation::run_parsed(&command, format, locale)
            }
            Ok(invocation::Request::Creation { command, format }) => {
                cli::run_creation(&command, format, locale)
            }
            Ok(invocation::Request::PanelRelocation { command, format }) => {
                cli::panel_relocation::run(&command, format, locale)
            }
            Ok(invocation::Request::LayoutExport { command, format }) => {
                cli::layouts::export(&command, format, locale)
            }
            Ok(invocation::Request::WorkspaceLayout { command, format }) => {
                cli::workspace_layout::run(&command, format, locale)
            }
            Ok(invocation::Request::LayoutApply { command, format }) => {
                cli::layouts::apply(&command, format, locale)
            }
            Ok(invocation::Request::WorkspaceCreation { command, format }) => {
                cli::workspace_creation::run(command, format, locale)
            }
            Ok(invocation::Request::ServerStart { format }) => {
                diagnostic_events::activation_started("server-start");
                let output = cli::session_start(format, locale);
                diagnostic_events::activation_finished("server-start-finished", output.status);
                output
            }
            Ok(invocation::Request::ServerRestart { format }) => {
                diagnostic_events::restart_started();
                let output = cli::server_restart(format, locale);
                diagnostic_events::activation_finished("server-restart-finished", output.status);
                output
            }
            Ok(invocation::Request::RestartSession { automatic }) => {
                diagnostic_events::restart_started();
                let output = cli::restart_session(automatic, locale);
                diagnostic_events::activation_finished("server-restart-finished", output.status);
                output
            }
            Ok(invocation::Request::ServerConnect) => {
                diagnostic_events::activation_started("relay-started");
                let output = cli::server_connect(locale);
                diagnostic_events::activation_finished("relay-exited", output.status);
                output
            }
            Ok(invocation::Request::Plugin { command, format }) => {
                cli::plugins::run(command, format, locale)
            }
            Ok(invocation::Request::ConfiguredCommand { command, format }) => {
                cli::configured_commands::run(&command, format, locale)
            }
            Ok(invocation::Request::PaneGraphics { command, format }) => {
                cli::pane_graphics::run(&command, format, locale)
            }
            Ok(invocation::Request::Events { command, format }) => {
                cli::events::run(&command, format, locale)
            }
            Ok(invocation::Request::ChannelShow { format }) => cli::channel::show(format, locale),
            Ok(invocation::Request::Update { channel, format }) => {
                cli::update::run(channel, 600_000, format, locale)
            }
            Ok(invocation::Request::Install {
                version,
                no_path,
                allow_downgrade,
                format,
            }) => {
                cli::update::install(version.as_deref(), no_path, allow_downgrade, format, locale)
            }
            Ok(invocation::Request::CompleteInstall {
                no_path,
                allow_downgrade,
            }) => cli::update::complete_install(no_path, allow_downgrade, locale),
            Ok(invocation::Request::AutomaticUpdate) => cli::update::automatic_update(locale),
            Ok(invocation::Request::AutomaticCheck) => cli::update::automatic_check(locale),
            Ok(invocation::Request::InstallerWindow) => cli::update::installer_window(locale),
            Ok(invocation::Request::TendWindowStore) => cli::update::tend_window_store(),
            Ok(invocation::Request::InstallOnOpening) => cli::update::install_on_opening(locale),
            Ok(invocation::Request::CreateWindowFolder) => cli::window_folder::create(locale),
            Ok(invocation::Request::StarHint { claim }) => cli::star_hint::run(claim),
            Ok(invocation::Request::RecordClientFailure { version }) => {
                cli::update::record_client_failure(&version)
            }
            Ok(invocation::Request::Uninstall {
                delete_data,
                confirm,
                format,
            }) => cli::update::uninstall(delete_data, confirm, format, locale),
            Ok(invocation::Request::InstallerUninstall { delete_data }) => {
                cli::update::installer_uninstall(delete_data, locale)
            }
            Ok(invocation::Request::NamedSession { command, format }) => {
                cli::named_sessions::run(&command, format, locale)
            }
            Ok(invocation::Request::RuntimeStatus { scope, format }) => {
                cli::runtime_status::run(scope, format, locale, cli::update::restart_tier::document)
            }
            Ok(invocation::Request::ServerStop { command, format }) => {
                cli::server_stop_command(&command, format, locale)
            }
            Ok(invocation::Request::SchemaExport {
                schema_id,
                path,
                format,
            }) => cli::export_schema(schema_id.as_deref(), &path, format, locale),
            Ok(invocation::Request::DiagnosticsCreate { path, format }) => {
                cli::create_diagnostics(&path, format, locale)
            }
            Ok(invocation::Request::Operation {
                operation_id,
                resume,
                format,
            }) => cli::operation::run(&operation_id, resume, format, locale),
            Ok(invocation::Request::Client { command, format }) => {
                cli::run_client_control(&command, format, locale)
            }
            Ok(invocation::Request::PanelAgent { command, format }) => {
                cli::panel_agent::run(&command, format, locale)
            }
            Ok(invocation::Request::PanelMetadata { command, format }) => {
                cli::panel_metadata::run(&command, format, locale)
            }
            Ok(invocation::Request::WorkspaceMetadata { command, format }) => {
                cli::workspace_metadata::run(&command, format, locale)
            }
            Ok(invocation::Request::WorkspaceGroupClose { command, format }) => {
                cli::run_workspace_group_close(&command, format, locale)
            }
            Ok(invocation::Request::WorktreeQuery { command, format }) => {
                cli::run_worktree_query(command, format, locale)
            }
            Ok(invocation::Request::RepositoryList { command, format }) => {
                cli::run_repository_list(command, format, locale)
            }
            Ok(invocation::Request::Worktree { command, format }) => {
                cli::run_worktree(command, format, locale)
            }
            Ok(invocation::Request::WindowTitle { title, format }) => {
                cli::window_title::run(title, format, locale)
            }
            Ok(invocation::Request::Notification { message, format }) => {
                cli::notification::run(message, format, locale)
            }
            Ok(invocation::Request::RuntimeConfiguration { action, format }) => {
                cli::runtime_configuration::run(action, format, locale)
            }
            Ok(invocation::Request::AgentManifests { command, format }) => {
                cli::agent_manifests::run(&command, format, locale)
            }
            Ok(invocation::Request::Doctor { format }) => cli::doctor::run(format, locale),
            Ok(invocation::Request::AgentStart { command, format }) => {
                cli::run_agent_start(&command, format, locale)
            }
        },
        locale,
    )
}

/// The language the settings file's `general.language` names. `system`, like settings that cannot
/// be read, keeps the locale `select_locale` chose.
fn configured_locale(system: Locale) -> Locale {
    use orchbee_workbench_protocol::NativeCopyLocale;
    match orchbee_local_runtime::read_user_settings(|name| env::var_os(name))
        .map(|load| load.settings.values.locale.native_copy())
    {
        Ok(NativeCopyLocale::EnUs) => Locale::EnUs,
        Ok(NativeCopyLocale::ZhCn) => Locale::ZhCn,
        Ok(NativeCopyLocale::System) | Err(_) => system,
    }
}

fn emit(mut result: cli::Output, locale: Locale) -> ExitCode {
    // A record a store could not use is named once, after the command's own diagnostics.
    for notice in orchbee_local_runtime::take_unshown_record_notices() {
        result.stderr.push_str(&locale.record_notice(&notice));
        result.stderr.push('\n');
    }
    emit_with(
        result,
        locale,
        &mut io::stdout().lock(),
        &mut io::stderr().lock(),
    )
}

/// The shared emit body behind `emit`, writable over injected streams so the
/// write-failure and finalization ordering is provable in tests.
fn emit_with(
    result: cli::Output,
    locale: Locale,
    stdout: &mut dyn Write,
    stderr: &mut dyn Write,
) -> ExitCode {
    let cli::Output {
        status,
        stdout: out,
        stderr: err,
        finalization,
    } = result;
    let mut failed = false;
    if write_stream(&mut *stdout, &out).is_err() {
        // The prepared document failed at the OS write: a localized diagnostic
        // on stderr is the only remaining channel; no second document follows.
        let _ = write_stream(
            &mut *stderr,
            crate::cli_text::CliText::new(locale)
                .cli_output_failed()
                .as_bytes(),
        );
        failed = true;
    } else if write_stream(&mut *stderr, err.as_bytes()).is_err() {
        failed = true;
    }
    // The owed finalization is consumed on every path — normal, write
    // failure, and the output-failure diagnostic itself — so the inherited
    // signal mask stays blocked through the last write attempt and is then
    // restored exactly. A restore failure is a terminal internal failure.
    if let Some(token) = finalization
        && token.release().is_err()
    {
        let _ = write_stream(
            &mut *stderr,
            crate::cli_text::CliText::new(locale)
                .cli_failure(&cli::Failure::new(cli::FailureKind::InternalFailure))
                .as_bytes(),
        );
        return ExitCode::FAILURE;
    }
    if failed {
        ExitCode::FAILURE
    } else {
        ExitCode::from(status)
    }
}

fn write_stream(mut writer: impl Write, payload: &[u8]) -> io::Result<()> {
    if payload.is_empty() {
        return Ok(());
    }
    writer.write_all(payload)?;
    writer.flush()
}

#[cfg(test)]
mod tests;
