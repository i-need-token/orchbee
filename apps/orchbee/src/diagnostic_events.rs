//! The Client's diagnostic log records (ORC-397): the TUI's start and end, what an opening of
//! Orchbee came to that found a version to go on with, the outcomes of the verbs that start or
//! relay to the local Session, and the link helper's token rights, Session starts and remote node
//! starts. Every other command writes none, so reads and the offline commands create no directory.
//! Records carry only tokens, counts and exit statuses.

// module-layer: workflow

use crate::local_activation::StartupFailure;
use orchbee_local_runtime::{LogLevel, LogRole, LogValue, install_diagnostic_log, log_event};

const VERSION: LogValue = LogValue::Token(env!("CARGO_PKG_VERSION"));

pub(crate) fn tui_started() {
    install_diagnostic_log(LogRole::Client);
    log_event(LogLevel::Info, "tui-started", &[("version", VERSION)]);
}

pub(crate) fn tui_exited(outcome: &crate::relaunch::TuiOutcome) {
    let (level, outcome) = match outcome {
        Ok(None) => (LogLevel::Info, "ok"),
        Ok(Some(_)) => (LogLevel::Info, "update"),
        Err(failure) => (LogLevel::Error, startup_failure(failure)),
    };
    log_event(
        level,
        "tui-exited",
        &[("outcome", LogValue::Token(outcome))],
    );
}

/// Records what an opening came to for which the release store named another version: `client` is
/// what the person opened, `desktop` or `tui`, and `outcome` is `installed`, or why the opening
/// installed nothing.
pub(crate) fn opening_settled(client: &'static str, outcome: &'static str) {
    install_diagnostic_log(LogRole::Client);
    log_event(
        LogLevel::Info,
        "opening",
        &[
            ("client", LogValue::Token(client)),
            ("outcome", LogValue::Token(outcome)),
        ],
    );
}

/// Records one activation verb's start before it runs.
pub(crate) fn activation_started(event: &'static str) {
    install_diagnostic_log(LogRole::Client);
    log_event(LogLevel::Info, event, &[("version", VERSION)]);
}

/// Records `server restart`'s start: `server-restart` with `version` and, on Windows, `elevated`
/// (`TokenIsElevated` of the requesting process's token, 0 or 1) when the token can be read, since
/// the running Server must open the successor this process starts with the right to end it.
pub(crate) fn restart_started() {
    install_diagnostic_log(LogRole::Client);
    #[cfg(windows)]
    if let Ok(rights) = orchbee_local_runtime::token_rights() {
        log_event(
            LogLevel::Info,
            "server-restart",
            &[
                ("version", VERSION),
                ("elevated", LogValue::Count(u64::from(rights.elevated))),
            ],
        );
        return;
    }
    log_event(LogLevel::Info, "server-restart", &[("version", VERSION)]);
}

/// Starts the link helper's log and records the rights its token passed the gate with:
/// `link-rights` with `level` (`low` or `medium`), `admin` (`deny-only` or `absent`) and `elevated`
/// (`TokenIsElevated`, 0 or 1, recorded only). The helper's `ensure-session` then writes what the
/// shared activation records for a start: `session-start-source` and, for a Server it starts,
/// `server-job`.
#[cfg(windows)]
pub(crate) fn link_started(rights: Option<orchbee_local_runtime::TokenRights>) {
    use orchbee_local_runtime::{Administrators, IntegrityLevel};
    install_diagnostic_log(LogRole::Client);
    let Some(rights) = rights else {
        return;
    };
    let level = match rights.level {
        IntegrityLevel::Low => "low",
        IntegrityLevel::Medium => "medium",
        IntegrityLevel::High => "high",
    };
    let admin = match rights.administrators {
        Administrators::Enabled => "enabled",
        Administrators::DenyOnly => "deny-only",
        Administrators::Absent => "absent",
    };
    log_event(
        LogLevel::Info,
        "link-rights",
        &[
            ("level", LogValue::Token(level)),
            ("admin", LogValue::Token(admin)),
            ("elevated", LogValue::Count(u64::from(rights.elevated))),
        ],
    );
}

/// Records why an elevated link helper refused to relaunch with standard rights: `link-rights`
/// with `outcome=refused` and `reason` `derive`, `still-elevated` or `start`. With
/// [`link_child_failed`], these are the elevated process's only writes.
#[cfg(windows)]
pub(crate) fn link_rights_refused(failure: orchbee_local_runtime::RelaunchFailure) {
    use orchbee_local_runtime::RelaunchFailure;
    install_diagnostic_log(LogRole::Client);
    let reason = match failure {
        RelaunchFailure::Derive => "derive",
        RelaunchFailure::StillElevated => "still-elevated",
        RelaunchFailure::Start => "start",
    };
    log_event(
        LogLevel::Error,
        "link-rights",
        &[
            ("outcome", LogValue::Token("refused")),
            ("reason", LogValue::Token(reason)),
        ],
    );
}

/// Records a relaunched link helper's exit status that no exit code can relay, one above 255:
/// `link-rights` with `outcome=child-failed` and `status`.
#[cfg(windows)]
pub(crate) fn link_child_failed(status: u32) {
    install_diagnostic_log(LogRole::Client);
    log_event(
        LogLevel::Error,
        "link-rights",
        &[
            ("outcome", LogValue::Token("child-failed")),
            ("status", LogValue::Count(u64::from(status))),
        ],
    );
}

/// How a link helper's `node` channel started its remote node.
pub(crate) enum NodeStart {
    /// The node's Worker connected.
    Connected,
    /// The node runs another release.
    VersionMismatch,
    /// This machine's person reclaimed the node, and the Session has not recorded it.
    Reclaimed,
    /// The start failed at `step` with `reason`.
    Failed {
        step: &'static str,
        reason: std::io::ErrorKind,
    },
}

/// Records how a link helper's `node` channel started its remote node: `node-start` with `outcome`
/// `connected`, `version-mismatch`, `reclaimed`, or `failed` with the failed `step` (`name`,
/// `cohort`, `record`, `endpoint`, `spawn` or `connect`) and the error kind as `reason`.
pub(crate) fn node_started(start: NodeStart) {
    install_diagnostic_log(LogRole::Client);
    match start {
        NodeStart::Connected => log_event(
            LogLevel::Info,
            "node-start",
            &[("outcome", LogValue::Token("connected"))],
        ),
        NodeStart::VersionMismatch => log_event(
            LogLevel::Warning,
            "node-start",
            &[("outcome", LogValue::Token("version-mismatch"))],
        ),
        NodeStart::Reclaimed => log_event(
            LogLevel::Info,
            "node-start",
            &[("outcome", LogValue::Token("reclaimed"))],
        ),
        NodeStart::Failed { step, reason } => log_event(
            LogLevel::Error,
            "node-start",
            &[
                ("outcome", LogValue::Token("failed")),
                ("step", LogValue::Token(step)),
                ("reason", LogValue::from(reason)),
            ],
        ),
    }
}

/// Records where a link helper created a remote node's Worker, as `server-job` records a Server's:
/// `node-job` with `outcome` `outside` for a Worker created outside the helper's Job, or `inside`
/// with the refused request's error kind as `reason`, when the Worker shares that Job and ends
/// with it.
#[cfg(windows)]
pub(crate) fn node_job(placement: orchbee_local_runtime::JobPlacement) {
    use orchbee_local_runtime::JobPlacement;
    match placement {
        JobPlacement::Outside => log_event(
            LogLevel::Info,
            "node-job",
            &[("outcome", LogValue::Token("outside"))],
        ),
        JobPlacement::Inside(kind) => log_event(
            LogLevel::Warning,
            "node-job",
            &[
                ("outcome", LogValue::Token("inside")),
                ("reason", LogValue::from(kind)),
            ],
        ),
    }
}

/// Records the exit status an activation verb answered.
pub(crate) fn activation_finished(event: &'static str, status: u8) {
    let level = if status == 0 {
        LogLevel::Info
    } else {
        LogLevel::Error
    };
    log_event(
        level,
        event,
        &[("status", LogValue::Count(u64::from(status)))],
    );
}

const fn startup_failure(failure: &StartupFailure) -> &'static str {
    match failure {
        StartupFailure::AlreadyInSession => "already-in-session",
        StartupFailure::Terminal => "terminal",
        StartupFailure::Cohort => "cohort",
        StartupFailure::Runtime | StartupFailure::Refused(_) => "runtime",
        StartupFailure::SocketPathTooLong => "socket-path-too-long",
        StartupFailure::RecoveryRequired => "recovery-required",
        StartupFailure::RecoveryBlocked(_) => "recovery-blocked",
        StartupFailure::ServerNotStarted(_) => "server-not-started",
        StartupFailure::ClientTooOld(_) => "client-too-old",
        StartupFailure::SessionTooOld(_) => "session-too-old",
        StartupFailure::OtherEnvironment => "other-environment",
        StartupFailure::DevelopmentBuildMismatch => "development-build-mismatch",
        StartupFailure::ElevatedSession => "admission",
        StartupFailure::Admission => "admission",
        StartupFailure::TimedOut => "timed-out",
        StartupFailure::SessionStopping => "session-stopping",
        StartupFailure::NodeUnreachable => "node-unreachable",
        StartupFailure::StoreUnavailable => "store-unavailable",
        StartupFailure::TerminalUnavailable => "terminal-unavailable",
        StartupFailure::OutcomeUnknown => "outcome-unknown",
        StartupFailure::Interface => "interface",
        StartupFailure::Configuration => "configuration",
    }
}
