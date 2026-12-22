//! Agent options: list limits, wait conditions and fences, and Agent selectors.

use super::{
    AgentSelector, AgentTarget, AgentWaitCondition, AgentWaitTimeout, ExpectedValue,
    FailureEnvelope, MAXIMUM_AGENT_NAME, MAXIMUM_SEND_PASTE_BYTES, MAXIMUM_WAIT_AGENTS, Options,
    ParseFailure, QueryCommand, Resource, TextSource, UsageContext, UsageReason, handles,
    missing_required, target, target_syntax::claimed_resource, unexpected_argument, usage_with,
};
use orchbee_agent_observation_protocol::{
    AgentSafeInteger, AgentSessionId, DEFAULT_LIST_LIMIT, MAXIMUM_LIST_LIMIT, MAXIMUM_SAFE_INTEGER,
};
use orchbee_workbench_protocol::PanelCustomLabel;

/// `agent list --limit`: the bounded page size, 1..=100, defaulting to the
/// wire contract's 50.
pub(super) fn agent_limit_option(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<u64, ParseFailure> {
    let Some(value) = options.limit.clone() else {
        return Ok(DEFAULT_LIST_LIMIT);
    };
    match value.parse::<u64>() {
        Ok(limit) if (1..=MAXIMUM_LIST_LIMIT).contains(&limit) => Ok(limit),
        _ => Err(usage_with(
            UsageReason::InvalidValue {
                context,
                option: "--limit",
                value,
                expected: ExpectedValue::AgentListLimit,
            },
            envelope,
        )),
    }
}

/// `agent wait --until <condition>`: the repeatable canonical condition
/// vocabulary — every value must be one of the fourteen names, a repeated
/// value is a duplicate flag. Omission stays explicit for each execution owner
/// to apply its existing default conditions.
pub(super) fn agent_until_option(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<Option<Vec<AgentWaitCondition>>, ParseFailure> {
    if options.until.is_empty() {
        return Ok(None);
    }
    let mut conditions = Vec::with_capacity(options.until.len());
    for value in &options.until {
        let Some(condition) = AgentWaitCondition::parse(value) else {
            return Err(usage_with(
                UsageReason::InvalidValue {
                    context,
                    option: "--until",
                    value: value.clone(),
                    expected: ExpectedValue::AgentWaitUntil,
                },
                envelope,
            ));
        };
        if conditions.contains(&condition) {
            return Err(usage_with(
                UsageReason::DuplicateOption {
                    context,
                    option: "--until",
                },
                envelope,
            ));
        }
        conditions.push(condition);
    }
    Ok(Some(conditions))
}

/// `agent wait --after-revision <n>`: the optional global-revision fence —
/// a nonnegative safe integer echoed verbatim into the emitted document.
pub(super) fn agent_after_revision_option(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<Option<AgentSafeInteger>, ParseFailure> {
    match &options.after_revision {
        Some(value) => match value.parse::<u64>() {
            Ok(revision) if revision <= MAXIMUM_SAFE_INTEGER => {
                Ok(Some(AgentSafeInteger::new(revision)))
            }
            _ => Err(usage_with(
                UsageReason::InvalidValue {
                    context,
                    option: "--after-revision",
                    value: value.clone(),
                    expected: ExpectedValue::AgentAfterRevision,
                },
                envelope,
            )),
        },
        None => Ok(None),
    }
}

/// `agent wait --timeout`, also under `agent prompt --wait`, `terminal stream` and `terminal attach`:
/// the total budget in milliseconds measured from command start. Explicit values are 1..=86400000,
/// one day, so a long Agent turn fits one wait. With the unified Agent
/// projection, which every platform serves, the default is no total timeout; a
/// canonical-only read keeps 600000.
pub(super) fn agent_wait_timeout_option(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<Option<AgentWaitTimeout>, ParseFailure> {
    if options.forever {
        if options.timeout.is_some() {
            return Err(usage_with(
                UsageReason::ConflictingOptions {
                    context,
                    first: "--forever",
                    second: "--timeout",
                },
                envelope,
            ));
        }
        return Ok(Some(AgentWaitTimeout::Forever));
    }
    let Some(value) = options.timeout.clone() else {
        return Ok(None);
    };
    match value.parse::<u32>() {
        Ok(timeout) if (1..=86_400_000).contains(&timeout) => {
            Ok(Some(AgentWaitTimeout::Milliseconds(timeout)))
        }
        _ => Err(usage_with(
            UsageReason::InvalidValue {
                context,
                option: "--timeout",
                value,
                expected: ExpectedValue::AgentWaitTimeout,
            },
            envelope,
        )),
    }
}

/// `agent start --name`: the title the Agent's terminal gets.
pub(super) fn agent_start_name(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<Option<PanelCustomLabel>, ParseFailure> {
    let Some(value) = options.name.as_deref() else {
        return Ok(None);
    };
    Some(value)
        .filter(|name| handles::is_plain_name(name) && name.chars().count() <= MAXIMUM_AGENT_NAME)
        .and_then(|name| PanelCustomLabel::parse(name).ok())
        .map(Some)
        .ok_or_else(|| {
            usage_with(
                UsageReason::InvalidValue {
                    context,
                    option: "--name",
                    value: value.to_owned(),
                    expected: ExpectedValue::AgentStartName,
                },
                envelope,
            )
        })
}

/// `agent start --task` or `--task-file`, where `-` reads standard input: the first message the
/// Agent gets.
pub(super) fn agent_start_task(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<Option<TextSource>, ParseFailure> {
    match (&options.task, options.task_file.as_deref()) {
        (Some(text), _) => message("--task", text, context, envelope).map(Some),
        (None, Some("-")) => Ok(Some(TextSource::Stdin)),
        (None, Some(path)) => Ok(Some(TextSource::File(path.to_owned()))),
        (None, None) => Ok(None),
    }
}

/// The text `agent send` sends: the one operand after the Agent, or its declared source.
pub(super) fn agent_send_text(
    words: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<TextSource, ParseFailure> {
    if let Some(path) = &options.file {
        return Ok(TextSource::File(path.clone()));
    }
    if options.stdin {
        return Ok(TextSource::Stdin);
    }
    match words.first() {
        Some(text) => message("<text>", text, context, envelope),
        None => Err(missing_required(context, "<text>", envelope)),
    }
}

fn message(
    option: &'static str,
    text: &str,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<TextSource, ParseFailure> {
    if text.trim().is_empty() || text.len() > MAXIMUM_SEND_PASTE_BYTES {
        return Err(usage_with(
            UsageReason::InvalidValue {
                context,
                option,
                value: String::new(),
                expected: ExpectedValue::PromptText,
            },
            envelope,
        ));
    }
    Ok(TextSource::Argument(text.to_owned()))
}

/// `agent wait` on the Agents `words`, more than one of them.
pub(super) fn agents_wait(
    words: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<QueryCommand, ParseFailure> {
    for (option, given) in [
        ("--client", options.client.is_some()),
        ("--after-revision", options.after_revision.is_some()),
    ] {
        if given {
            return Err(usage_with(
                UsageReason::OneAgentOnly { context, option },
                envelope,
            ));
        }
    }
    if let Some(word) = words.get(MAXIMUM_WAIT_AGENTS) {
        return Err(unexpected_argument(context, word, envelope));
    }
    Ok(QueryCommand::AgentsWait {
        agents: words
            .iter()
            .map(|word| agent_selector(&[word], options, context, envelope))
            .collect::<Result<_, _>>()?,
        until: agent_until_option(options, context, envelope)?,
        timeout_ms: agent_wait_timeout_option(options, context, envelope)?,
    })
}

pub(super) fn agent_selector(
    words: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<AgentTarget, ParseFailure> {
    if words.len() > 1 {
        return Err(usage_with(
            UsageReason::UnexpectedArgument {
                context,
                value: words[1].to_owned(),
            },
            envelope,
        ));
    }
    let selected = usize::from(!words.is_empty())
        + usize::from(options.panel.is_some())
        + usize::from(options.terminal.is_some());
    if selected > 1 {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: "<agent>",
                second: "--panel / --terminal",
            },
            envelope,
        ));
    }
    if let Some(value) = &options.terminal {
        return Ok(AgentTarget::Terminal {
            target: target(value.clone(), Resource::Terminal, envelope)?,
        });
    }
    if let Some(value) = &options.panel {
        return Ok(AgentTarget::Panel {
            target: target(value.clone(), Resource::Panel, envelope)?,
        });
    }
    if let Some(value) = words.first() {
        if let Some(value) = value
            .strip_prefix('@')
            .unwrap_or(value)
            .strip_prefix("agent:")
        {
            let selector = if value.bytes().all(|b| b.is_ascii_digit()) {
                value
                    .parse::<usize>()
                    .ok()
                    .filter(|n| *n > 0 && *n <= 4096 && n.to_string() == value)
                    .map(AgentSelector::Ordinal)
            } else {
                orchbee_agent_observation_protocol::AgentProviderId::parse(value)
                    .ok()
                    .map(|kind| AgentSelector::Kind(kind.to_string()))
            }
            .ok_or_else(|| {
                usage_with(
                    UsageReason::InvalidValue {
                        context,
                        option: "<agent>",
                        value: format!("agent:{value}"),
                        expected: ExpectedValue::AgentName,
                    },
                    envelope,
                )
            })?;
            return Ok(AgentTarget::Projection { selector });
        }
        match claimed_resource(value) {
            Some(Resource::Terminal) => {
                return Ok(AgentTarget::Terminal {
                    target: target((*value).to_owned(), Resource::Terminal, envelope)?,
                });
            }
            Some(_) => {
                return Ok(AgentTarget::Panel {
                    target: target((*value).to_owned(), Resource::Panel, envelope)?,
                });
            }
            None => {}
        }
        if let Ok(target) = AgentSessionId::parse(value) {
            return Ok(AgentTarget::Auto { target });
        }
        return PanelCustomLabel::parse(value.trim())
            .ok()
            .filter(|name| !name.as_str().chars().any(char::is_control))
            .map(|name| AgentTarget::Name { name })
            .ok_or_else(|| {
                usage_with(
                    UsageReason::InvalidValue {
                        context,
                        option: "<agent>",
                        value: (*value).to_owned(),
                        expected: ExpectedValue::AgentTarget,
                    },
                    envelope,
                )
            });
    }
    Err(usage_with(
        UsageReason::MissingRequired {
            context,
            requirement: "<agent> or --panel <id|selector> or --terminal <id|selector>",
        },
        envelope,
    ))
}
