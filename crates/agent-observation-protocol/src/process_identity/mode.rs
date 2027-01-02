//! Per-provider invocation mode grammar and its classifier. Every grammar is data;
//! anything the grammar does not list is unclassified, never interactive.

use crate::AgentReportProvider;

pub(super) mod grammar;

/// Whether an invocation's arguments start the provider's interactive interface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentInvocationMode {
    Interactive,
    /// Version, help, print, exec, login, update, server, and similar forms.
    Noninteractive,
    /// The grammar does not cover the arguments.
    Unclassified,
}

/// One provider's documented argument grammar. `--help`, `-h`, and `--version` are
/// noninteractive for every provider. Options match before `=`; `--` ends options.
#[derive(Debug)]
pub struct AgentModeGrammar {
    /// Options that select a noninteractive form wherever they appear.
    pub noninteractive_options: &'static [&'static str],
    /// First positional words that select a noninteractive subcommand.
    pub noninteractive_commands: &'static [&'static str],
    /// First positional words that select an interactive subcommand.
    pub interactive_commands: &'static [&'static str],
    /// Whether only an interactive subcommand starts the interactive interface; without one,
    /// a bare launch and any other invocation stay unclassified.
    pub requires_command: bool,
    /// Interactive options without a value.
    pub interactive_flags: &'static [&'static str],
    /// Interactive options written bare or as `--name=value`; they never consume the next argument.
    pub interactive_optional_options: &'static [&'static str],
    /// Interactive options that consume the next argument unless written with `=`.
    pub interactive_options: &'static [&'static str],
    /// Interactive options that consume every argument up to the next option unless written with `=`.
    pub interactive_list_options: &'static [&'static str],
    /// Those of the options above whose value is the folder the Agent works in.
    pub folder_options: &'static [&'static str],
    /// The mode of other positional arguments, such as an initial prompt or a project path. A first
    /// one that may name a command of a newer release never counts as interactive.
    pub positional: AgentInvocationMode,
}

const COMMON_NONINTERACTIVE: [&str; 3] = ["--help", "-h", "--version"];

impl AgentReportProvider {
    /// Classifies the arguments after the program name with this provider's grammar.
    pub fn classify_invocation(self, args: &[String]) -> AgentInvocationMode {
        self.registry_entry().grammar.classify(args)
    }
}

impl AgentModeGrammar {
    /// Whether the interactive option `name` needs a value.
    pub fn takes_value(&self, name: &str) -> bool {
        self.interactive_options.contains(&name) || self.interactive_list_options.contains(&name)
    }

    /// The value of the interactive option `name` at the start of `rest`, the arguments after it,
    /// where it was written without `=`; empty for one that needs none or has none.
    pub fn value<'a>(&self, name: &str, rest: &'a [String]) -> &'a [String] {
        let words = if self.interactive_options.contains(&name) {
            rest.len().min(1)
        } else if self.interactive_list_options.contains(&name) {
            rest.iter()
                .take_while(|word| !word.starts_with('-'))
                .count()
        } else {
            0
        };
        &rest[..words]
    }

    /// Whether an option in `args` names the folder the Agent works in by the one it starts in.
    pub fn names_folder_from_start(&self, args: &[String]) -> bool {
        args.iter().enumerate().any(|(index, arg)| {
            let (name, folder) = match arg.split_once('=') {
                Some((name, folder)) => (name, Some(folder)),
                None => (arg.as_str(), args.get(index + 1).map(String::as_str)),
            };
            self.folder_options.contains(&name)
                && folder.is_some_and(|folder| {
                    !folder.starts_with(['/', '\\']) && folder.as_bytes().get(1) != Some(&b':')
                })
        })
    }

    pub fn classify(&self, args: &[String]) -> AgentInvocationMode {
        let mut mode = AgentInvocationMode::Interactive;
        let mut first_positional = true;
        let mut command = false;
        let mut may_have_value = false;
        let mut index = 0;
        while let Some(arg) = args.get(index) {
            index += 1;
            let may_be_value = std::mem::take(&mut may_have_value);
            if arg == "--" {
                if index < args.len() {
                    mode = worse(mode, self.positional);
                }
                break;
            }
            if arg.len() > 1 && arg.starts_with('-') {
                let (name, inline_value) = match arg.split_once('=') {
                    Some((name, _)) => (name, true),
                    None => (arg.as_str(), false),
                };
                if COMMON_NONINTERACTIVE.contains(&name)
                    || self.noninteractive_options.contains(&name)
                {
                    return AgentInvocationMode::Noninteractive;
                }
                if self.interactive_optional_options.contains(&name) {
                    may_have_value = !inline_value;
                    continue;
                }
                if self.interactive_flags.contains(&name) && !inline_value {
                    continue;
                }
                if self.takes_value(name) {
                    if !inline_value {
                        let value = self.value(name, &args[index..]).len();
                        if value == 0 {
                            mode = AgentInvocationMode::Unclassified;
                        }
                        index += value;
                    }
                    continue;
                }
                mode = AgentInvocationMode::Unclassified;
                continue;
            }
            let mut word = self.positional;
            if std::mem::take(&mut first_positional) {
                if self.noninteractive_commands.contains(&arg.as_str()) {
                    return AgentInvocationMode::Noninteractive;
                }
                if self.interactive_commands.contains(&arg.as_str()) {
                    command = true;
                    continue;
                }
                if word == AgentInvocationMode::Interactive
                    && !may_be_value
                    && may_name_command(arg)
                {
                    word = AgentInvocationMode::Unclassified;
                }
            }
            mode = worse(mode, word);
        }
        if self.requires_command && !command {
            return AgentInvocationMode::Unclassified;
        }
        mode
    }
}

/// Whether `word` may name a command that the grammar does not list, as one a newer release
/// brought. Several words, a path and text in another script never do.
fn may_name_command(word: &str) -> bool {
    word.starts_with(|first: char| first.is_ascii_alphabetic())
        && word
            .chars()
            .all(|letter| letter.is_ascii_alphanumeric() || "-_:".contains(letter))
}

fn worse(current: AgentInvocationMode, next: AgentInvocationMode) -> AgentInvocationMode {
    use AgentInvocationMode as M;
    match (current, next) {
        (M::Unclassified, _) | (_, M::Unclassified) => M::Unclassified,
        (M::Noninteractive, _) | (_, M::Noninteractive) => M::Noninteractive,
        (M::Interactive, M::Interactive) => M::Interactive,
    }
}
