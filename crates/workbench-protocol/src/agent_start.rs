//! User-provided arguments for a fresh Agent launch, the choices a person makes for one run, and
//! the first message a start carries. The argument input groups literal argv words across
//! platforms and has no expansions. Each shell owns quoting on delivery.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// A startable Agent's canonical provider id from the closed catalog. The Server resolves it to
/// the command the new shell runs first; the caller never supplies command text.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct AgentStartSelector(orchbee_agent_observation_protocol::StartableAgent);
impl AgentStartSelector {
    #[must_use]
    pub fn parse(provider_id: &str) -> Option<Self> {
        orchbee_agent_observation_protocol::StartableAgent::parse(provider_id).map(Self)
    }
    #[must_use]
    pub const fn agent(self) -> orchbee_agent_observation_protocol::StartableAgent {
        self.0
    }

    /// The known providers, in catalog order.
    pub fn all() -> impl Iterator<Item = Self> {
        orchbee_agent_observation_protocol::STARTABLE_AGENT_PROVIDER_IDS
            .iter()
            .filter_map(|id| Self::parse(id))
    }
}
impl TryFrom<String> for AgentStartSelector {
    type Error = &'static str;
    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(&value).ok_or("unknown startable Agent provider")
    }
}
impl From<AgentStartSelector> for String {
    fn from(value: AgentStartSelector) -> Self {
        value.0.id().to_owned()
    }
}

/// The most UTF-8 bytes of a model id an Agent lists.
pub const MAXIMUM_AGENT_MODEL_ID_BYTES: usize = 128;
/// The most UTF-8 bytes of a first message: those of a text the Agent interface types.
pub const MAXIMUM_AGENT_MESSAGE_BYTES: usize = 128 * 1024;
/// The most bytes of an Agent's own conversation id.
const MAXIMUM_CHOSEN_CONVERSATION_BYTES: usize = 128;

/// A model id as an Agent lists it, its thinking effort included: a letter or a digit, then
/// letters, digits and `._:/@+=-`. It never starts with a dash, so it cannot read as an option.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct AgentModelId(String);
impl AgentModelId {
    #[must_use]
    pub fn parse(value: &str) -> Option<Self> {
        let mut bytes = value.bytes();
        let first = bytes.next()?;
        (value.len() <= MAXIMUM_AGENT_MODEL_ID_BYTES
            && first.is_ascii_alphanumeric()
            && bytes.all(|byte| byte.is_ascii_alphanumeric() || b"._:/@+=-".contains(&byte)))
        .then(|| Self(value.to_owned()))
    }
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
impl TryFrom<String> for AgentModelId {
    type Error = &'static str;
    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(&value).ok_or("invalid Agent model id")
    }
}
impl From<AgentModelId> for String {
    fn from(value: AgentModelId) -> Self {
        value.0
    }
}

/// The mode an Agent starts in: what it does without asking.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentStartMode {
    /// What the Agent's own settings allow.
    Default,
    /// Edits files.
    AcceptEdits,
    /// Edits files and runs the commands it takes for safe. Not every account has it.
    Auto,
    /// Plans, and changes nothing.
    Plan,
}

/// One thing a person may choose for a run of an Agent.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentChoice {
    Model,
    Mode,
    Conversation,
}

/// What a person chose for one run of the Agent an `agentStart` names. Each choice becomes an
/// option of that run's first command only; none is written to the Agent's settings. Null keeps
/// what the configured launch arguments give.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentChoices {
    /// A model id the Agent's start options listed.
    #[serde(deserialize_with = "nullable")]
    pub model: Option<AgentModelId>,
    #[serde(deserialize_with = "nullable")]
    pub mode: Option<AgentStartMode>,
    /// An earlier conversation of the Agent's to go on with.
    #[serde(deserialize_with = "nullable")]
    pub conversation_id: Option<String>,
}
impl AgentChoices {
    /// The choices made, in the order `model`, `mode`, `conversation`.
    pub fn chosen(&self) -> impl Iterator<Item = AgentChoice> {
        [
            self.model.as_ref().map(|_| AgentChoice::Model),
            self.mode.map(|_| AgentChoice::Mode),
            self.conversation_id
                .as_ref()
                .map(|_| AgentChoice::Conversation),
        ]
        .into_iter()
        .flatten()
    }

    /// Whether the conversation id is one as an Agent names its own: ASCII letters, digits, `-`
    /// and `_`, the bounds of a Panel Agent conversation id.
    #[must_use]
    pub fn valid(&self) -> bool {
        self.conversation_id.as_deref().is_none_or(|id| {
            (1..=MAXIMUM_CHOSEN_CONVERSATION_BYTES).contains(&id.len())
                && id
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
        })
    }

    /// Whether `provider` takes every choice made, the mode among its own.
    #[must_use]
    pub fn taken_by(&self, provider: AgentStartSelector) -> bool {
        self.chosen()
            .all(|choice| provider.takes().contains(&choice))
            && self
                .mode
                .is_none_or(|mode| provider.modes().contains(&mode))
    }
}

/// The start of an Agent that waits for a person to start it: the Agent, the choices its start
/// passes, the folder and the machine it starts on. It never holds what a person writes for it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentDraft {
    pub provider_id: AgentStartSelector,
    /// Null keeps what the Agent's configured launch arguments give.
    #[serde(deserialize_with = "nullable")]
    pub choices: Option<AgentChoices>,
    /// Null for the folder a new Tab of its Workspace starts in.
    #[serde(deserialize_with = "nullable")]
    pub directory: Option<crate::WorkbenchDirectoryPath>,
    pub machine: crate::WorkbenchPlacement,
}
impl AgentDraft {
    /// Whether its choices are ones its Agent takes.
    #[must_use]
    pub fn valid(&self) -> bool {
        agent_start_consistent(Some(self.provider_id), self.choices.as_ref(), None)
    }
}

/// Whether `choices` and `message` stand beside the Agent start `start` they belong to, and are
/// ones its provider takes.
#[must_use]
pub fn agent_start_consistent(
    start: Option<AgentStartSelector>,
    choices: Option<&AgentChoices>,
    message: Option<&AgentMessage>,
) -> bool {
    match start {
        None => choices.is_none() && message.is_none(),
        Some(provider) => {
            choices.is_none_or(|choices| choices.valid() && choices.taken_by(provider))
                && message.is_none_or(|message| message.valid() && provider.takes_message())
        }
    }
}

/// What the Server does with a first message once the Agent takes one.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentMessageKind {
    /// Sends it.
    Send,
    /// Puts it in the Agent's prompt box and sends nothing.
    Draft,
}

/// A person's first message to the Agent an `agentStart` names, which the Server holds in memory
/// only until it is typed. Debug output never includes the text.
#[derive(Clone, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentMessage {
    pub kind: AgentMessageKind,
    pub text: String,
}
impl AgentMessage {
    #[must_use]
    pub fn valid(&self) -> bool {
        agent_message_text(&self.text)
    }
}
impl std::fmt::Debug for AgentMessage {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AgentMessage")
            .field("kind", &self.kind)
            .field("text_bytes", &self.text.len())
            .finish()
    }
}

/// Whether `value` is a text the Agent interface types: not blank, at most
/// [`MAXIMUM_AGENT_MESSAGE_BYTES`], with no control character but a tab or a line break, since the
/// Terminal Host pastes no other.
#[must_use]
pub fn agent_message_text(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_MESSAGE_BYTES
        && value
            .chars()
            .all(|c| c == '\t' || c == '\n' || !c.is_control())
}

fn nullable<'de, D: serde::Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    Option::<T>::deserialize(deserializer)
}

pub const MAXIMUM_AGENT_ARGUMENT_INPUT_BYTES: usize = 2048;
const MAXIMUM_CUSTOM_ARGUMENTS: usize = 24;

/// Optional launch preferences per startable Agent. Providers absent from the map use defaults.
pub type UserAgentLaunchSettings = BTreeMap<AgentStartSelector, UserAgentLaunch>;

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct UserAgentLaunch {
    pub yolo: bool,
    pub arguments: String,
}

impl AgentStartSelector {
    /// The provider's spelling in a dotted settings key.
    pub fn settings_id(self) -> String {
        self.agent().id().replace('-', "_")
    }

    pub fn arguments_key(self) -> String {
        format!("agents.launch.{}.arguments", self.settings_id())
    }

    pub fn yolo_key(self) -> String {
        format!("agents.launch.{}.yolo", self.settings_id())
    }

    /// The choices a person may make for a run of this provider: those the Server knows how to
    /// pass as the provider's own launch options.
    #[must_use]
    pub fn takes(self) -> &'static [AgentChoice] {
        match self.agent().id() {
            "antigravity" => &[
                AgentChoice::Model,
                AgentChoice::Mode,
                AgentChoice::Conversation,
            ],
            _ => &[],
        }
    }

    /// Whether a start of this provider may carry a first message: the Server reads its screens,
    /// so it can tell when the Agent takes one.
    #[must_use]
    pub fn takes_message(self) -> bool {
        self.agent().id() == "antigravity"
    }

    /// The modes a run of this provider can be started in, in the order it cycles through them.
    /// agy 1.6 takes only these three in `--mode`; its unnamed mode that asks first is reached
    /// only from its own settings.
    #[must_use]
    pub fn modes(self) -> &'static [AgentStartMode] {
        match self.agent().id() {
            "antigravity" => &[
                AgentStartMode::AcceptEdits,
                AgentStartMode::Auto,
                AgentStartMode::Plan,
            ],
            _ => &[],
        }
    }

    /// `arguments` with `choices` in force for one run: each option a choice replaces leaves with
    /// its value, and the choices follow, so the run's choice wins and no option appears twice. A
    /// chosen model replaces the model and the effort, which its id carries; a chosen mode
    /// replaces the mode and the unattended-approvals flag; a chosen conversation replaces any
    /// other choice of conversation. Nothing after `--` is an option.
    #[must_use]
    pub fn with_choices(self, arguments: Vec<String>, choices: &AgentChoices) -> Vec<String> {
        if self.agent().id() != "antigravity" {
            return arguments;
        }
        // Options that take a value, and flags that take none, each choice replaces.
        let mut valued: Vec<&str> = Vec::new();
        let mut flags: Vec<&str> = Vec::new();
        if choices.model.is_some() {
            valued.extend(["model", "effort"]);
        }
        if choices.mode.is_some() {
            valued.push("mode");
            flags.push("dangerously-skip-permissions");
        }
        if choices.conversation_id.is_some() {
            valued.extend(["conversation", "resume", "r"]);
            flags.extend(["continue", "c"]);
        }
        // agy's other options that take a value, whose value is never read as an option.
        let passed = ["settings", "prompt-interactive", "i"];
        let mut kept = Vec::with_capacity(arguments.len() + 6);
        let mut arguments = arguments.into_iter();
        while let Some(argument) = arguments.next() {
            if argument == "--" {
                kept.push(argument);
                kept.extend(arguments.by_ref());
                break;
            }
            let name = argument
                .strip_prefix("--")
                .or_else(|| argument.strip_prefix('-'))
                .filter(|_| argument.len() > 1);
            let Some(name) = name else {
                kept.push(argument);
                continue;
            };
            let (name, inline) = name
                .split_once('=')
                .map_or((name, false), |(name, _)| (name, true));
            if valued.contains(&name) {
                if !inline {
                    arguments.next();
                }
            } else if passed.contains(&name) {
                kept.push(argument);
                if !inline {
                    kept.extend(arguments.next());
                }
            } else if !flags.contains(&name) {
                kept.push(argument);
            }
        }
        // Options go before `--`, which ends them.
        let end = kept
            .iter()
            .position(|argument| argument == "--")
            .unwrap_or(kept.len());
        let mut chosen = Vec::with_capacity(6);
        if let Some(model) = &choices.model {
            chosen.extend(["--model".to_owned(), model.as_str().to_owned()]);
        }
        if let Some(mode) = choices.mode {
            let mode = match mode {
                AgentStartMode::Default => "default",
                AgentStartMode::AcceptEdits => "accept-edits",
                AgentStartMode::Auto => "auto",
                AgentStartMode::Plan => "plan",
            };
            chosen.extend(["--mode".to_owned(), mode.to_owned()]);
        }
        if let Some(conversation) = &choices.conversation_id {
            chosen.extend(["--conversation".to_owned(), conversation.clone()]);
        }
        kept.splice(end..end, chosen);
        kept
    }

    /// This provider's native opt-in for unattended approvals, if Orchbee offers it.
    pub fn yolo_flag(self) -> Option<&'static str> {
        match self.agent().id() {
            "antigravity" | "claude-code" => Some("--dangerously-skip-permissions"),
            "codex" => Some("--dangerously-bypass-approvals-and-sandbox"),
            "cursor" | "github-copilot" => Some("--yolo"),
            "gemini" | "qwen-code" => Some("--approval-mode=yolo"),
            "grok" => Some("--always-approve"),
            _ => None,
        }
    }

    /// An explicit permission or sandbox option supersedes the launch preference.
    pub fn overrides_yolo(self, arguments: &[String]) -> bool {
        let (long, short): (&[&str], &[&str]) = match self.agent().id() {
            "antigravity" => (
                &["--dangerously-skip-permissions", "--sandbox", "--mode"],
                &[],
            ),
            "claude-code" => (
                &["--dangerously-skip-permissions", "--permission-mode"],
                &[],
            ),
            "codex" => (
                &[
                    "--dangerously-bypass-approvals-and-sandbox",
                    "--sandbox",
                    "--ask-for-approval",
                    "--approve-for-me",
                    "--not-so-yolo",
                    "--full-auto",
                    "--yolo",
                ],
                &["-s", "-a"],
            ),
            "cursor" => (&["--yolo", "--force", "--sandbox"], &[]),
            "gemini" => (&["--approval-mode", "--yolo"], &["-y"]),
            "github-copilot" => (
                &[
                    "--yolo",
                    "--allow-all",
                    "--allow-all-tools",
                    "--allow-tool",
                    "--deny-tool",
                    "--assisted-approval",
                ],
                &[],
            ),
            "grok" => (
                &[
                    "--always-approve",
                    "--yolo",
                    "--permission-mode",
                    "--dangerously-skip-permissions",
                    "--allow",
                    "--deny",
                    "--sandbox",
                ],
                &[],
            ),
            "qwen-code" => (&["--approval-mode", "--yolo", "--sandbox"], &["-s"]),
            _ => return false,
        };
        arguments
            .iter()
            .take_while(|arg| arg.as_str() != "--")
            .any(|arg| {
                let name = arg.split_once('=').map_or(arg.as_str(), |(name, _)| name);
                long.contains(&name) || short.iter().any(|option| arg.starts_with(option))
            })
    }
}

impl UserAgentLaunch {
    /// The extra arguments a fresh start appends to the provider's fixed arguments.
    pub fn extra_arguments(
        &self,
        provider: AgentStartSelector,
    ) -> Result<Vec<String>, &'static str> {
        let mut arguments = parse_agent_arguments(&self.arguments)?;
        if self.yolo
            && let Some(flag) = provider.yolo_flag()
            && !provider.overrides_yolo(&arguments)
        {
            arguments.insert(0, flag.to_owned());
        }
        Ok(arguments)
    }
}

/// Single or double quotes group words, including an empty word. In a quoted word a backslash
/// escapes its matching quote; other backslashes are literal so Windows paths retain them.
pub fn parse_agent_arguments(input: &str) -> Result<Vec<String>, &'static str> {
    if input.len() > MAXIMUM_AGENT_ARGUMENT_INPUT_BYTES {
        return Err("value-too-long");
    }
    let mut arguments = Vec::new();
    let mut word = String::new();
    let mut started = false;
    let mut quote = None;
    let mut input = input.chars().peekable();
    while let Some(character) = input.next() {
        if character.is_control() && (character != '\t' || quote.is_some()) {
            return Err("invalid-value");
        }
        match quote {
            Some(end) if character == end => quote = None,
            Some(end) if character == '\\' && input.peek() == Some(&end) => {
                word.push(end);
                input.next();
            }
            Some(_) => word.push(character),
            None if matches!(character, ' ' | '\t') => {
                if started {
                    arguments.push(std::mem::take(&mut word));
                    started = false;
                }
            }
            None => {
                started = true;
                if matches!(character, '\'' | '"') {
                    quote = Some(character);
                } else {
                    word.push(character);
                }
            }
        }
    }
    if quote.is_some() {
        return Err("unclosed-quote");
    }
    if started {
        arguments.push(word);
    }
    if arguments.len() > MAXIMUM_CUSTOM_ARGUMENTS {
        return Err("too-many-arguments");
    }
    Ok(arguments)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| (*value).to_owned()).collect()
    }

    #[test]
    fn a_runs_choice_replaces_every_spelling_of_its_option_once() {
        let choices = AgentChoices {
            model: AgentModelId::parse("pro:high"),
            mode: Some(AgentStartMode::Plan),
            conversation_id: Some("c-1".to_owned()),
        };
        let configured = strings(&[
            "-model",
            "flash",
            "--effort=low",
            "--settings",
            "-c",
            "--mode",
            "auto",
            "--dangerously-skip-permissions",
            "-r",
            "c-0",
            "--continue",
            "-i",
            "--model",
            "--",
            "--model",
            "x",
        ]);
        assert_eq!(
            AgentStartSelector::parse("antigravity")
                .unwrap()
                .with_choices(configured.clone(), &choices),
            strings(&[
                "--settings",
                "-c",
                "-i",
                "--model",
                "--model",
                "pro:high",
                "--mode",
                "plan",
                "--conversation",
                "c-1",
                "--",
                "--model",
                "x",
            ])
        );
        let kept = AgentChoices {
            model: None,
            mode: None,
            conversation_id: None,
        };
        assert_eq!(
            AgentStartSelector::parse("antigravity")
                .unwrap()
                .with_choices(configured.clone(), &kept),
            configured
        );
        assert_eq!(
            AgentStartSelector::parse("codex")
                .unwrap()
                .with_choices(configured.clone(), &choices),
            configured
        );
    }
}
