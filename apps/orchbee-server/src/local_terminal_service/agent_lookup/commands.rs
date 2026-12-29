//! agy's `/` commands: those built into its release, from data compiled into the Server, then the
//! person's own, which the Agent's machine tells for the folder.
use std::sync::OnceLock;

use orchbee_workbench_protocol::{
    AgentCommandKind as Kind, AgentCommandList, AgentLookupCommand, MAXIMUM_AGENT_LOOKUP_COMMANDS,
};

/// The built-in commands of agy releases, in their menu's order.
const BUILT_IN: &str = include_str!("../../../resources/agent-interface/antigravity-commands.toml");

#[derive(serde::Deserialize)]
struct Releases {
    release: Vec<Release>,
}

#[derive(serde::Deserialize)]
struct Release {
    commands: Vec<String>,
}

fn built_in() -> &'static [String] {
    static NAMES: OnceLock<Vec<String>> = OnceLock::new();
    NAMES.get_or_init(|| {
        toml::from_str::<Releases>(BUILT_IN)
            .ok()
            .and_then(|releases| releases.release.into_iter().next_back())
            .map(|release| release.commands)
            .unwrap_or_default()
    })
}

/// agy's commands, with the person's `own`; only the built-in ones, as a partial list, where nothing
/// told those.
pub(super) fn agy(own: Option<AgentCommandList>) -> AgentCommandList {
    let mut commands: Vec<AgentLookupCommand> = built_in()
        .iter()
        .map(|name| AgentLookupCommand {
            name: name.clone(),
            argument_hint: None,
            kind: Kind::BuiltIn,
            description: None,
        })
        .collect();
    let Some(own) = own else {
        return AgentCommandList {
            commands,
            partial: true,
        };
    };
    let mut partial = own.partial;
    for command in own.commands {
        if commands.iter().any(|taken| taken.name == command.name) {
            continue;
        }
        if commands.len() == MAXIMUM_AGENT_LOOKUP_COMMANDS {
            partial = true;
            break;
        }
        commands.push(command);
    }
    AgentCommandList { commands, partial }
}
