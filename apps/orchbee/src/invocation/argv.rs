//! Argv admission: the UTF-8 and total byte envelope checked before any option interpretation,
//! the hidden helpers other programs run, each in both spellings a release may send, then machine
//! routing.

use super::{
    FailureEnvelope, MAXIMUM_ARGUMENT_BYTES, OutputFormat, ParseFailure, SelectedRequest,
    UsageReason, machine_routing, usage_with,
};
use orchbee_local_runtime::{
    AUTOMATIC_CHECK_HELPER, AUTOMATIC_UPDATE_HELPER, CLIENT_FAILURE_HELPER,
    RESTART_SESSION_AUTOMATIC, RESTART_SESSION_HELPER, SessionName, WINDOW_INSTALLER_HELPER,
};
use orchbee_release_records::CrossBuildName;
use std::ffi::OsString;

/// The completion helper, which the Client that published a copy runs in that copy.
const COMPLETE_INSTALL: CrossBuildName = CrossBuildName {
    current: "--complete-install",
    earlier: "--complete-install-v1",
};
/// The uninstaller helper, which a platform uninstaller of any release may run.
const INSTALLER_UNINSTALL: CrossBuildName = CrossBuildName {
    current: "--installer-uninstall",
    earlier: "--installer-uninstall-v1",
};
/// The window-store cleanup helper, which Desktop Main runs through its own bundled Client.
const TEND_WINDOW_STORE: CrossBuildName = CrossBuildName {
    current: "--tend-window-store",
    earlier: "--tend-window-store-v1",
};
/// The opening helper, which Desktop Main runs through its own bundled Client.
const INSTALL_ON_OPENING: &str = "--install-on-opening";
/// The window-folder helper, which Desktop Main runs through its own bundled Client.
const CREATE_WINDOW_FOLDER: CrossBuildName = CrossBuildName {
    current: "--create-window-folder",
    earlier: "--create-window-folder-v1",
};
/// The star-hint helper, which Desktop Main runs through its own bundled Client.
const STAR_HINT: &str = "--star-hint";

/// Parse the full argv tail into a typed request. The argv envelope (UTF-8 and
/// total byte budget) is validated before any option interpretation.
pub(crate) fn parse_selected_request(
    arguments: impl Iterator<Item = OsString>,
) -> Result<SelectedRequest, ParseFailure> {
    let mut tokens = Vec::new();
    let mut total_bytes = 0_usize;
    for argument in arguments {
        let Some(text) = argument.to_str() else {
            return Err(usage_with(
                UsageReason::ArgumentEnvelope,
                FailureEnvelope::Silent,
            ));
        };
        total_bytes += text.len();
        if total_bytes > MAXIMUM_ARGUMENT_BYTES {
            return Err(usage_with(
                UsageReason::ArgumentEnvelope,
                FailureEnvelope::Silent,
            ));
        }
        tokens.push(text.to_owned());
    }
    // A published copy completes its own install wherever `install` runs, and a Client failure is
    // recorded in whatever store the helper runs from; only Windows has a platform uninstaller to
    // start the uninstaller helper.
    let helper = complete_install(&tokens)
        .or_else(|| record_client_failure(&tokens))
        .map(|request| (super::grammar::Availability::Portable, request))
        .or_else(|| {
            installer_uninstall(&tokens)
                .map(|request| (super::grammar::Availability::Windows, request))
        });
    if let Some((availability, request)) = helper {
        return Ok(SelectedRequest {
            availability,
            format: None,
            request,
            session: None,
        });
    }
    if let Some(request) = automatic_update(&tokens) {
        // Its only reader is the Server, so a refusal before the update is a JSON document too.
        // Execution admission refuses it where `update` does not run.
        return Ok(SelectedRequest {
            availability: super::grammar::Availability::Portable,
            format: Some(OutputFormat::Json),
            request,
            session: None,
        });
    }
    if let Some((session, automatic)) = restart_session(&tokens) {
        // Its only reader is the Server, so a refusal before the restart is a JSON document too.
        return Ok(SelectedRequest {
            availability: super::grammar::Availability::Portable,
            format: Some(OutputFormat::Json),
            request: super::Request::RestartSession { automatic },
            session: Some(session),
        });
    }
    if let Some(request) = installer_window(&tokens) {
        // Setup and install.sh read its answer, so a refusal before the install is a JSON document.
        return Ok(SelectedRequest {
            availability: super::grammar::Availability::Portable,
            format: Some(OutputFormat::Json),
            request,
            session: None,
        });
    }
    if let Some(request) = tend_window_store(&tokens) {
        return Ok(SelectedRequest {
            availability: super::grammar::Availability::Portable,
            format: None,
            request,
            session: None,
        });
    }
    if let Some(request) = install_on_opening(&tokens).or_else(|| create_window_folder(&tokens)) {
        // Desktop Main reads its answer, so a refusal is a JSON document.
        return Ok(SelectedRequest {
            availability: super::grammar::Availability::Portable,
            format: Some(OutputFormat::Json),
            request,
            session: None,
        });
    }
    if let Some(request) = star_hint(&tokens) {
        return Ok(SelectedRequest {
            availability: super::grammar::Availability::Portable,
            format: None,
            request,
            session: None,
        });
    }
    machine_routing::parse(tokens)
}

/// The star-hint helper `--star-hint (count|claim)`, run by Desktop Main through its own bundled
/// Client. This helper grammar is permanent; a change adds a new helper name.
fn star_hint(tokens: &[String]) -> Option<super::Request> {
    let [first, step] = tokens else { return None };
    let claim = match step.as_str() {
        "count" => false,
        "claim" => true,
        _ => return None,
    };
    (first == STAR_HINT).then_some(super::Request::StarHint { claim })
}

/// The window-folder helper `--create-window-folder`, alone, run by Desktop Main through its own
/// bundled Client before its window opens. This helper grammar is permanent; a change adds a new
/// helper name.
fn create_window_folder(tokens: &[String]) -> Option<super::Request> {
    matches!(tokens, [only] if CREATE_WINDOW_FOLDER.is(only.as_str()))
        .then_some(super::Request::CreateWindowFolder)
}

/// The window installer helper `--installer-window`, alone. A build that does not install
/// window versions does not know it, so there it reaches the grammar as an unknown option. This
/// helper grammar is permanent; a change adds a new helper name.
fn installer_window(tokens: &[String]) -> Option<super::Request> {
    (orchbee_local_runtime::window_updates_live()
        && matches!(tokens, [only] if WINDOW_INSTALLER_HELPER.is(only.as_str())))
    .then_some(super::Request::InstallerWindow)
}

/// The window-store cleanup helper `--tend-window-store`, alone, run by Desktop Main through its
/// own bundled Client after startup.
fn tend_window_store(tokens: &[String]) -> Option<super::Request> {
    (orchbee_local_runtime::window_updates_live()
        && matches!(tokens, [only] if TEND_WINDOW_STORE.is(only.as_str())))
    .then_some(super::Request::TendWindowStore)
}

/// The opening helper `--install-on-opening`, alone, run by Desktop Main through its own bundled
/// Client before its first window. This helper grammar is permanent; a change adds a new helper
/// name.
fn install_on_opening(tokens: &[String]) -> Option<super::Request> {
    (orchbee_local_runtime::window_updates_live()
        && matches!(tokens, [only] if only == INSTALL_ON_OPENING))
    .then_some(super::Request::InstallOnOpening)
}

/// The automatic helper `--automatic-update`, or `--automatic-update-check`, which stops after the
/// check, each alone. A build that does not run automatic updates does not know them, so there they
/// reach the grammar as unknown options. This helper grammar is permanent; a change adds a new
/// helper name.
fn automatic_update(tokens: &[String]) -> Option<super::Request> {
    let [only] = tokens else {
        return None;
    };
    if !orchbee_local_runtime::automatic_updates_live() {
        None
    } else if AUTOMATIC_UPDATE_HELPER.is(only.as_str()) {
        Some(super::Request::AutomaticUpdate)
    } else {
        (only == AUTOMATIC_CHECK_HELPER).then_some(super::Request::AutomaticCheck)
    }
}

/// The restart helper `--restart-session <session> [--automatic]`, which a Session's Server runs
/// with the name its runtime folder spells. This helper grammar is permanent; a change adds a new
/// helper name.
fn restart_session(tokens: &[String]) -> Option<(SessionName, bool)> {
    let (session, automatic) = match tokens {
        [first, session] if first == RESTART_SESSION_HELPER => (session, false),
        [first, session, flag]
            if first == RESTART_SESSION_HELPER && flag == RESTART_SESSION_AUTOMATIC =>
        {
            (session, true)
        }
        _ => return None,
    };
    Some((SessionName::parse(session).ok()?, automatic))
}

/// The Client-failure helper `--record-client-failure <version>`, with exactly one version. A
/// build that does not run automatic updates does not know it, so there it reaches the grammar as
/// an unknown option. This helper grammar is permanent; a change adds a new helper name.
fn record_client_failure(tokens: &[String]) -> Option<super::Request> {
    match tokens {
        [first, version]
            if orchbee_local_runtime::automatic_updates_live()
                && CLIENT_FAILURE_HELPER.is(first.as_str()) =>
        {
            Some(super::Request::RecordClientFailure {
                version: version.clone(),
            })
        }
        _ => None,
    }
}

/// The completion helper `--complete-install [--no-path] [--allow-downgrade]`, each flag at
/// most once and in any order. This helper grammar is permanent; a change adds a new helper name.
fn complete_install(tokens: &[String]) -> Option<super::Request> {
    let (first, flags) = tokens.split_first()?;
    if !COMPLETE_INSTALL.is(first.as_str()) {
        return None;
    }
    let (mut no_path, mut allow_downgrade) = (false, false);
    for flag in flags {
        let seen = match flag.as_str() {
            "--no-path" => &mut no_path,
            "--allow-downgrade" => &mut allow_downgrade,
            _ => return None,
        };
        if std::mem::replace(seen, true) {
            return None;
        }
    }
    Some(super::Request::CompleteInstall {
        no_path,
        allow_downgrade,
    })
}

/// The uninstaller helper `--installer-uninstall [--delete-data]`. This helper grammar is
/// permanent; a change adds a new helper name.
fn installer_uninstall(tokens: &[String]) -> Option<super::Request> {
    match tokens {
        [first] if INSTALLER_UNINSTALL.is(first.as_str()) => Some(false),
        [first, flag] if INSTALLER_UNINSTALL.is(first.as_str()) && flag == "--delete-data" => {
            Some(true)
        }
        _ => None,
    }
    .map(|delete_data| super::Request::InstallerUninstall { delete_data })
}

#[cfg(test)]
pub(crate) fn parse_request(
    arguments: impl Iterator<Item = OsString>,
) -> Result<super::Request, ParseFailure> {
    parse_selected_request(arguments).map(|selected| selected.request)
}
