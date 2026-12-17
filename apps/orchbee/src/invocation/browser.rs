//! `browser`: the web pages Agents open and operate, and the Session's browser profiles, parsed
//! before any effect. Where a page opens, on which machine and with which profile follow from the
//! caller's terminal and the options; the snapshot settles them when the command runs. A page
//! closes with `content close`.

mod operations;

pub(super) use operations::PageOptions;
pub(crate) use operations::{BrowserNavigation, BrowserOperation, PageCommand};

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, Resource, Target,
    UsageContext, UsageReason, check_scope, client_control::client_id, machines::valid_selector,
    missing_command, missing_required, required, target, unexpected_argument, unknown_command,
    usage_with,
};
use orchbee_workbench_protocol::WorkbenchClientId;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum BrowserCommand {
    Open(BrowserOpen),
    List,
    Get(Target),
    /// `browser set-machine <page> --to <machine>`; the machine is the selector as typed.
    SetMachine {
        page: Target,
        to: String,
    },
    SetProfile {
        page: Target,
        profile: BrowserProfileChoice,
    },
    ProfileList,
    /// `browser read|screenshot|send|navigate|wait` and `browser cdp start|close`: one operation
    /// on one page.
    Operate(PageCommand),
}

/// `browser open <url>`: the address as typed, which the command completes as the address bar
/// does, and where the page goes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct BrowserOpen {
    pub(crate) url: String,
    /// The placement named; without one, beside the caller or `--panel`, else a new Tab.
    pub(crate) placement: Option<BrowserPlacement>,
    pub(crate) place: Option<BrowserPlace>,
    /// The `--machine` selector, which the machine routing prefix fills in.
    pub(crate) machine: Option<String>,
    pub(crate) profile: BrowserProfileChoice,
    pub(crate) focus: bool,
    pub(crate) client: Option<WorkbenchClientId>,
}

impl BrowserOpen {
    /// Where the page goes: the placement named, else beside the caller or the named Panel, else
    /// a new Tab of the named Area or Workspace.
    pub(crate) const fn placement(&self) -> BrowserPlacement {
        match (self.placement, &self.place) {
            (Some(placement), _) => placement,
            (None, Some(BrowserPlace::Area(_) | BrowserPlace::Workspace(_))) => {
                BrowserPlacement::Tab
            }
            (None, Some(BrowserPlace::Panel(_)) | None) => BrowserPlacement::Beside,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum BrowserPlacement {
    Beside,
    Tab,
    Float,
    Peek,
}

impl BrowserPlacement {
    /// The placement one of the grammar's `--placement` words names.
    fn parse(word: &str) -> Option<Self> {
        match word {
            "beside" => Some(Self::Beside),
            "tab" => Some(Self::Tab),
            "float" => Some(Self::Float),
            "peek" => Some(Self::Peek),
            _ => None,
        }
    }
}

/// The place `--panel`, `--area` or `--workspace` names, in place of the caller's.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum BrowserPlace {
    Panel(Target),
    Area(Target),
    Workspace(Target),
}

/// The profile a page takes: Default without `--profile`, a profile by its name, or a new blank
/// Temporary one.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum BrowserProfileChoice {
    Default,
    Named(String),
    Temporary,
}

pub(super) fn parse(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let command = match words {
        ["browser", "open", url] => BrowserCommand::Open(open(url, options, envelope)?),
        ["browser", "list"] => {
            check_scope(options, UsageContext::Path("browser list"), envelope)?;
            BrowserCommand::List
        }
        ["browser", "get", page] => {
            check_scope(options, UsageContext::Path("browser get"), envelope)?;
            BrowserCommand::Get(page_target(page, envelope)?)
        }
        ["browser", "set-machine", page] => {
            let context = UsageContext::Path("browser set-machine");
            check_scope(options, context, envelope)?;
            let to = required(&options.to, context, "'--to'", envelope)?;
            if !valid_selector(&to) {
                return Err(usage_with(
                    UsageReason::InvalidValue {
                        context,
                        option: "--to",
                        value: to,
                        expected: ExpectedValue::MachineSelector,
                    },
                    envelope,
                ));
            }
            BrowserCommand::SetMachine {
                page: page_target(page, envelope)?,
                to,
            }
        }
        ["browser", "set-profile", page] => {
            let context = UsageContext::Path("browser set-profile");
            check_scope(options, context, envelope)?;
            if options.profile.is_none() && !options.temporary {
                return Err(missing_required(
                    context,
                    "'--profile' or '--temporary'",
                    envelope,
                ));
            }
            BrowserCommand::SetProfile {
                page: page_target(page, envelope)?,
                profile: profile(options),
            }
        }
        ["browser", "profile", "list"] => {
            check_scope(
                options,
                UsageContext::Path("browser profile list"),
                envelope,
            )?;
            BrowserCommand::ProfileList
        }
        [
            "browser",
            verb @ ("read" | "screenshot" | "send" | "navigate" | "wait"),
            page,
        ] => operations::parse(path(verb), page, options, envelope)?,
        ["browser", "cdp", verb @ ("start" | "close"), page] => {
            operations::parse(cdp_path(verb), page, options, envelope)?
        }
        ["browser", "cdp", verb @ ("start" | "close")] => {
            return Err(missing_required(
                UsageContext::Path(cdp_path(verb)),
                "<page>",
                envelope,
            ));
        }
        ["browser", "cdp", verb @ ("start" | "close"), _, extra, ..] => {
            return Err(unexpected_argument(
                UsageContext::Path(cdp_path(verb)),
                extra,
                envelope,
            ));
        }
        ["browser", "cdp", verb, ..] => {
            return Err(unknown_command(
                UsageContext::Path("browser cdp"),
                verb,
                envelope,
            ));
        }
        ["browser", "cdp"] => {
            return Err(missing_command(UsageContext::Path("browser cdp"), envelope));
        }
        ["browser", "open"] => {
            return Err(missing_required(
                UsageContext::Path("browser open"),
                "<url>",
                envelope,
            ));
        }
        [
            "browser",
            verb @ ("get" | "set-machine" | "set-profile" | "read" | "screenshot" | "send"
            | "navigate" | "wait"),
        ] => {
            return Err(missing_required(
                UsageContext::Path(path(verb)),
                "<page>",
                envelope,
            ));
        }
        [
            "browser",
            verb @ ("open" | "get" | "set-machine" | "set-profile" | "read" | "screenshot" | "send"
            | "navigate" | "wait"),
            _,
            extra,
            ..,
        ]
        | ["browser", verb @ "list", extra, ..] => {
            return Err(unexpected_argument(
                UsageContext::Path(path(verb)),
                extra,
                envelope,
            ));
        }
        ["browser", "profile", "list", extra, ..] => {
            return Err(unexpected_argument(
                UsageContext::Path("browser profile list"),
                extra,
                envelope,
            ));
        }
        ["browser", "profile", verb, ..] => {
            return Err(unknown_command(
                UsageContext::Path("browser profile"),
                verb,
                envelope,
            ));
        }
        ["browser", "profile"] => {
            return Err(missing_command(
                UsageContext::Path("browser profile"),
                envelope,
            ));
        }
        ["browser", verb, ..] => {
            return Err(unknown_command(
                UsageContext::Path("browser"),
                verb,
                envelope,
            ));
        }
        _ => return Err(missing_command(UsageContext::Path("browser"), envelope)),
    };
    Ok(Request::Browser {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

fn path(verb: &str) -> &'static str {
    match verb {
        "open" => "browser open",
        "list" => "browser list",
        "get" => "browser get",
        "set-machine" => "browser set-machine",
        "set-profile" => "browser set-profile",
        "read" => "browser read",
        "screenshot" => "browser screenshot",
        "send" => "browser send",
        "navigate" => "browser navigate",
        _ => "browser wait",
    }
}

fn cdp_path(verb: &str) -> &'static str {
    if verb == "start" {
        "browser cdp start"
    } else {
        "browser cdp close"
    }
}

fn page_target(value: &str, envelope: FailureEnvelope) -> Result<Target, ParseFailure> {
    target(value.to_owned(), Resource::Content, envelope)
}

fn profile(options: &Options) -> BrowserProfileChoice {
    match (&options.profile, options.temporary) {
        (_, true) => BrowserProfileChoice::Temporary,
        (Some(name), false) => BrowserProfileChoice::Named(name.clone()),
        (None, false) => BrowserProfileChoice::Default,
    }
}

/// `browser open`: one place at most, `--area` only with a new Tab, no place for a Peek, which
/// opens in a Desktop window, and `--client` only for a Peek or with `--focus`, which moves the
/// keyboard to the page in that window.
fn open(
    url: &str,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<BrowserOpen, ParseFailure> {
    let context = UsageContext::Path("browser open");
    check_scope(options, context, envelope)?;
    let conflict = |first, second| {
        usage_with(
            UsageReason::ConflictingOptions {
                context,
                first,
                second,
            },
            envelope,
        )
    };
    let placement = options
        .placement
        .as_deref()
        .map(|value| {
            BrowserPlacement::parse(value).ok_or_else(|| {
                usage_with(
                    UsageReason::InvalidValue {
                        context,
                        option: "--placement",
                        value: value.to_owned(),
                        expected: ExpectedValue::DeclaredValue,
                    },
                    envelope,
                )
            })
        })
        .transpose()?;
    let named = |value: &Option<String>, resource| {
        value
            .as_ref()
            .map(|value| target(value.clone(), resource, envelope))
            .transpose()
    };
    let places = [
        named(&options.panel, Resource::Panel)?
            .map(|panel| ("--panel", BrowserPlace::Panel(panel))),
        named(&options.area, Resource::Area)?.map(|area| ("--area", BrowserPlace::Area(area))),
        named(&options.workspace, Resource::Workspace)?
            .map(|workspace| ("--workspace", BrowserPlace::Workspace(workspace))),
    ];
    let mut places = places.into_iter().flatten();
    let place = places.next();
    if let (Some((first, _)), Some((second, _))) = (&place, places.next()) {
        return Err(conflict(first, second));
    }
    match (placement, &place) {
        // A Peek opens in a window, over whatever it shows, so no place in a Workspace takes it.
        (Some(BrowserPlacement::Peek), Some((flag, _))) => {
            return Err(conflict("--placement", flag));
        }
        (Some(BrowserPlacement::Beside | BrowserPlacement::Float), Some(("--area", _)))
        | (Some(BrowserPlacement::Beside), Some(("--workspace", _))) => {
            return Err(conflict(
                "--placement",
                place.as_ref().map_or("--area", |(flag, _)| flag),
            ));
        }
        _ => {}
    }
    let peek = placement == Some(BrowserPlacement::Peek);
    if options.focus && peek {
        return Err(conflict("--placement", "--focus"));
    }
    if options.focus && options.client.is_none() {
        return Err(missing_required(context, "'--client'", envelope));
    }
    if options.client.is_some() && !options.focus && !peek {
        return Err(missing_required(
            context,
            "'--focus' or '--placement peek'",
            envelope,
        ));
    }
    Ok(BrowserOpen {
        url: url.to_owned(),
        placement,
        place: place.map(|(_, place)| place),
        machine: None,
        profile: profile(options),
        focus: options.focus,
        client: client_id(options, context, envelope)?,
    })
}
