//! The page operations of `browser`: one operation on one page within a timeout, parsed and bounded
//! as the page host bounds it before anything reaches the Session. An address to go to is
//! completed when the command runs, as `browser open` completes it.

use super::{BrowserCommand, page_target};
use crate::invocation::{
    ExpectedValue, FailureEnvelope, Options, ParseFailure, Target, UsageContext, UsageReason,
    check_scope, missing_required, usage_with,
};
use orchbee_workbench_protocol::{
    MAXIMUM_PAGE_INPUT_TEXT_BYTES, MAXIMUM_PAGE_SELECT_VALUES, MAXIMUM_PAGE_TIMEOUT_MS,
    PageElement, PageInput, PageInputText, PageKey, PageReadSource, PageScrollDirection,
    PageWaitCondition,
};
use std::num::NonZeroU32;

/// One operation on the page `page`, which the page host, the page or its condition may take
/// `timeout_ms` for.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PageCommand {
    pub(crate) page: Target,
    pub(crate) operation: BrowserOperation,
    pub(crate) timeout_ms: u32,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum BrowserOperation {
    Read(PageReadSource),
    /// The image goes to `output`, a path on the caller's machine.
    Screenshot {
        output: String,
    },
    Send(PageInput),
    Navigate(BrowserNavigation),
    Wait(PageWaitCondition),
    CdpStart,
    CdpClose,
}

impl BrowserOperation {
    /// Whether the operation only reads the page, so an answer lost on the way changes nothing.
    pub(crate) const fn reads(&self) -> bool {
        matches!(
            self,
            Self::Read(_) | Self::Screenshot { .. } | Self::Wait(_)
        )
    }
}

/// Where `browser navigate` goes: an address as typed, or a step in the page's history.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum BrowserNavigation {
    Url(String),
    Back,
    Forward,
    Reload,
}

/// The options only page operations take: one input of `browser send` and its operands, and one
/// destination of `browser navigate`.
#[derive(Default)]
pub(in crate::invocation) struct PageOptions {
    pub(in crate::invocation) click: Option<String>,
    pub(in crate::invocation) fill: Option<String>,
    pub(in crate::invocation) type_text: Option<String>,
    pub(in crate::invocation) hover: Option<String>,
    pub(in crate::invocation) select: Option<String>,
    pub(in crate::invocation) scroll: Option<String>,
    pub(in crate::invocation) element: Option<String>,
    /// Every `--value` in argv order: the options `--select` picks.
    pub(in crate::invocation) values: Vec<String>,
    pub(in crate::invocation) url: Option<String>,
    pub(in crate::invocation) back: bool,
    pub(in crate::invocation) forward: bool,
    pub(in crate::invocation) reload: bool,
}

/// How long each operation may take without `--timeout`: a load or a condition gets longer.
fn default_timeout(path: &str) -> u32 {
    match path {
        "browser navigate" | "browser wait" => 30_000,
        _ => 10_000,
    }
}

/// `<path> <page>` for the command paths that operate a page, from `browser read` to
/// `browser cdp close`.
pub(super) fn parse(
    path: &'static str,
    page: &str,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<BrowserCommand, ParseFailure> {
    let context = UsageContext::Path(path);
    check_scope(options, context, envelope)?;
    let invalid = |option, value: &str, expected| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option,
                value: value.to_owned(),
                expected,
            },
            envelope,
        )
    };
    let operation = match path {
        "browser read" => BrowserOperation::Read(match options.output_source.as_deref() {
            None | Some("snapshot") => PageReadSource::Snapshot,
            Some("text") => PageReadSource::Text,
            Some("console") => PageReadSource::Console,
            Some(other) => return Err(invalid("--source", other, ExpectedValue::DeclaredValue)),
        }),
        "browser screenshot" => {
            let output = options
                .output
                .clone()
                .ok_or_else(|| missing_required(context, "'--output'", envelope))?;
            if !crate::invocation::schema_export::valid_path(&output) {
                return Err(invalid("--output", &output, ExpectedValue::OutputFilePath));
            }
            BrowserOperation::Screenshot { output }
        }
        "browser send" => BrowserOperation::Send(input(options, context, envelope)?),
        "browser navigate" => BrowserOperation::Navigate(navigation(options, context, envelope)?),
        "browser wait" => {
            let mut until = options.until.iter();
            let (Some(condition), None) = (until.next(), until.next()) else {
                return Err(if options.until.is_empty() {
                    missing_required(context, "'--until'", envelope)
                } else {
                    usage_with(
                        UsageReason::DuplicateOption {
                            context,
                            option: "--until",
                        },
                        envelope,
                    )
                });
            };
            BrowserOperation::Wait(
                wait_condition(condition).ok_or_else(|| {
                    invalid("--until", condition, ExpectedValue::PageWaitCondition)
                })?,
            )
        }
        "browser cdp start" => BrowserOperation::CdpStart,
        _ => BrowserOperation::CdpClose,
    };
    let timeout_ms = match &options.timeout {
        None => default_timeout(path),
        Some(value) => value
            .parse::<u32>()
            .ok()
            .filter(|timeout| (1..=MAXIMUM_PAGE_TIMEOUT_MS).contains(timeout))
            .ok_or_else(|| invalid("--timeout", value, ExpectedValue::PageTimeout))?,
    };
    Ok(BrowserCommand::Operate(PageCommand {
        page: page_target(page, envelope)?,
        operation,
        timeout_ms,
    }))
}

/// The one input `browser send` names, with the operands it takes and no other.
fn input(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<PageInput, ParseFailure> {
    let page = &options.page;
    let key = match options.keys.as_slice() {
        [] => None,
        [key] => Some(key.as_str()),
        [_, _, ..] => {
            return Err(usage_with(
                UsageReason::DuplicateOption {
                    context,
                    option: "--key",
                },
                envelope,
            ));
        }
    };
    let actions = [
        ("--click", page.click.as_deref()),
        ("--fill", page.fill.as_deref()),
        ("--type", page.type_text.as_deref()),
        ("--key", key),
        ("--hover", page.hover.as_deref()),
        ("--select", page.select.as_deref()),
        ("--scroll", page.scroll.as_deref()),
    ];
    let mut named = actions
        .into_iter()
        .filter_map(|(flag, value)| value.map(|value| (flag, value)));
    let Some((action, value)) = named.next() else {
        return Err(missing_required(
            context,
            "one of '--click', '--fill', '--type', '--key', '--hover', '--select' or '--scroll'",
            envelope,
        ));
    };
    if let Some((second, _)) = named.next() {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: action,
                second,
            },
            envelope,
        ));
    }
    let invalid = |option, value: &str, expected| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option,
                value: value.to_owned(),
                expected,
            },
            envelope,
        )
    };
    let reference = |option, value: &str| {
        element(value).ok_or_else(|| invalid(option, value, ExpectedValue::PageElement))
    };
    let text = |option, value: &str| {
        PageInputText::parse(value)
            .map_err(|_| invalid(option, value, ExpectedValue::PageInputText))
    };
    // `--element` names where typing, a key or scrolling goes; the other inputs name their own.
    let target = page
        .element
        .as_deref()
        .map(|value| reference("--element", value))
        .transpose()?;
    let stray = |flag| {
        usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: action,
                second: flag,
            },
            envelope,
        )
    };
    if target.is_some() && !matches!(action, "--type" | "--key" | "--scroll") {
        return Err(stray("--element"));
    }
    if options.text.is_some() && action != "--fill" {
        return Err(stray("--text"));
    }
    if !page.values.is_empty() && action != "--select" {
        return Err(stray("--value"));
    }
    Ok(match action {
        "--click" => PageInput::Click {
            element: reference(action, value)?,
        },
        "--fill" => PageInput::Fill {
            element: reference(action, value)?,
            text: text(
                "--text",
                options
                    .text
                    .as_deref()
                    .ok_or_else(|| missing_required(context, "'--text'", envelope))?,
            )?,
        },
        "--type" => PageInput::Type {
            element: target,
            text: text(action, value)?,
        },
        "--key" => PageInput::Key {
            element: target,
            key: PageKey::parse(value)
                .map_err(|_| invalid(action, value, ExpectedValue::PageKey))?,
        },
        "--hover" => PageInput::Hover {
            element: reference(action, value)?,
        },
        "--select" => {
            if page.values.is_empty() {
                return Err(missing_required(context, "'--value'", envelope));
            }
            let values = page
                .values
                .iter()
                .map(|value| text("--value", value))
                .collect::<Result<Vec<_>, _>>()?;
            if values.len() > MAXIMUM_PAGE_SELECT_VALUES
                || values
                    .iter()
                    .map(|value| value.as_str().len())
                    .sum::<usize>()
                    > MAXIMUM_PAGE_INPUT_TEXT_BYTES
            {
                return Err(invalid(
                    "--value",
                    &page.values.join(" "),
                    ExpectedValue::PageSelectValues,
                ));
            }
            PageInput::Select {
                element: reference(action, value)?,
                values,
            }
        }
        _ => PageInput::Scroll {
            element: target,
            direction: match value {
                "up" => PageScrollDirection::Up,
                "down" => PageScrollDirection::Down,
                "left" => PageScrollDirection::Left,
                "right" => PageScrollDirection::Right,
                _ => return Err(invalid(action, value, ExpectedValue::DeclaredValue)),
            },
        },
    })
}

/// The one destination `browser navigate` names.
fn navigation(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<BrowserNavigation, ParseFailure> {
    let page = &options.page;
    let destinations = [
        (
            "--url",
            page.url
                .as_ref()
                .map(|url| BrowserNavigation::Url(url.clone())),
        ),
        ("--back", page.back.then_some(BrowserNavigation::Back)),
        (
            "--forward",
            page.forward.then_some(BrowserNavigation::Forward),
        ),
        ("--reload", page.reload.then_some(BrowserNavigation::Reload)),
    ];
    let mut named = destinations
        .into_iter()
        .filter_map(|(flag, destination)| destination.map(|destination| (flag, destination)));
    let Some((first, destination)) = named.next() else {
        return Err(missing_required(
            context,
            "one of '--url', '--back', '--forward' or '--reload'",
            envelope,
        ));
    };
    if let Some((second, _)) = named.next() {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first,
                second,
            },
            envelope,
        ));
    }
    Ok(destination)
}

/// An element reference as a snapshot's `[ref=e5]` reads, `e5`, or with a leading `@`, which
/// PowerShell drops unless it is quoted.
fn element(value: &str) -> Option<PageElement> {
    let digits = value.strip_prefix('@').unwrap_or(value).strip_prefix('e')?;
    if digits.starts_with('0') || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    digits
        .parse::<u32>()
        .ok()
        .and_then(NonZeroU32::new)
        .map(PageElement::new)
}

/// `load`, `text:<text>` or `url:<pattern>`, whose text or pattern is not empty.
fn wait_condition(value: &str) -> Option<PageWaitCondition> {
    if value == "load" {
        return Some(PageWaitCondition::Load {});
    }
    let (kind, operand) = value.split_once(':')?;
    let operand = (!operand.is_empty())
        .then(|| PageInputText::parse(operand).ok())
        .flatten()?;
    match kind {
        "text" => Some(PageWaitCondition::Text { text: operand }),
        "url" => Some(PageWaitCondition::Url { pattern: operand }),
        _ => None,
    }
}
