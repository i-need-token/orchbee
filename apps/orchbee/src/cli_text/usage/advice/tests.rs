//! Advice names only what this grammar has, for guesses at commands, options and values.

use super::{advice, dropped, names, offered};
use crate::invocation::{ExpectedValue, UsageContext, UsageReason, usage_option_candidates};

fn command(context: UsageContext, word: &str) -> Vec<String> {
    advice(&UsageReason::UnknownCommand {
        context,
        word: word.to_owned(),
    })
    .candidates
}

fn option(context: UsageContext, option: &str) -> Vec<String> {
    advice(&UsageReason::UnknownOption {
        context,
        option: option.to_owned(),
    })
    .candidates
}

#[test]
fn every_declared_name_stands_for_something_this_grammar_has() {
    for (scope, words, commands) in names::COMMANDS {
        for word in *words {
            let path = format!("{scope} {word}");
            assert!(!offered(path.trim_start()), "{path} is a command");
        }
        for command in *commands {
            assert!(command.starts_with("--") || offered(command), "{command}");
        }
    }
    for dropped in names::DROPPED {
        assert!(!offered(dropped.path), "{} is a command", dropped.path);
        assert!(dropped.now.is_none_or(offered), "{:?}", dropped.now);
    }
    for (command, words, option) in names::OPTIONS {
        let flag = option.split(' ').next().unwrap();
        let context = if command.is_empty() {
            UsageContext::Root
        } else {
            UsageContext::Path(command)
        };
        let admitted = usage_option_candidates(context);
        assert!(admitted.contains(&flag), "{command} {flag}");
        for word in words.iter().filter(|_| !command.is_empty()) {
            assert!(!admitted.contains(word), "{command} takes {word}");
        }
    }
    for (words, key) in names::KEYS {
        assert!(crate::invocation::names_key(key), "{key}");
        for word in *words {
            assert!(!crate::invocation::names_key(word), "{word} is a key");
        }
    }
    for (words, condition) in names::UNTIL {
        let known = crate::invocation::AgentWaitCondition::parse;
        assert!(known(condition).is_some(), "{condition}");
        for word in *words {
            assert!(known(word).is_none(), "{word} is a condition");
        }
    }
}

#[test]
fn a_guessed_command_names_the_one_it_means() {
    for (context, word, meant) in [
        (UsageContext::Path("agent"), "run", "orchbee agent start"),
        (UsageContext::Path("agent"), "message", "orchbee agent send"),
        (
            UsageContext::Path("workspace"),
            "delete",
            "orchbee workspace close",
        ),
        (
            UsageContext::Path("worktree"),
            "rm",
            "orchbee worktree remove",
        ),
        (UsageContext::Path("agent"), "List", "orchbee agent list"),
        (UsageContext::Root, "agents", "orchbee agent list"),
        (UsageContext::Root, "spawn", "orchbee agent start"),
        (UsageContext::Root, "agnet", "orchbee agent"),
    ] {
        assert_eq!(command(context, word), [meant], "{word}");
    }
    // A verb alone may belong to several families.
    assert_eq!(
        command(UsageContext::Root, "send"),
        ["orchbee agent send", "orchbee terminal send"]
    );
    // It may mean the whole Session.
    assert!(command(UsageContext::Root, "stop").is_empty());
    // Help for a guessed command answers as the command does.
    let help = advice(&UsageReason::UnknownHelpTopic {
        path: "agent run".to_owned(),
    });
    assert_eq!(help.candidates, ["orchbee agent start"]);
    assert_eq!(help.help.as_deref(), Some("agent start"));
}

#[test]
fn a_dropped_command_tells_its_release_whatever_follows_it() {
    let context = UsageContext::Path("agent");
    let word = "rename".to_owned();
    let dropped = dropped(&UsageReason::UnknownCommand { context, word }).unwrap();
    assert_eq!(dropped.release, "0.1.0-beta.20");
    assert_eq!(dropped.now, Some("panel rename"));
}

#[test]
fn the_guide_lists_every_dropped_command_as_a_change() {
    for guide in [
        include_str!("../../../../docs/cli-agent-skill.md"),
        include_str!("../../../../docs/cli-agent-skill.zh-CN.md"),
    ] {
        let (_, changes) = guide.split_once("<!-- topic changes: ").unwrap();
        for dropped in names::DROPPED {
            assert!(changes.contains(&format!("`{}`", dropped.path)));
        }
    }
}

#[test]
fn a_guessed_guide_topic_names_the_one_that_tells_about_it() {
    for (typed, meant) in [
        ("agents", "agent"),
        ("panel", "layout"),
        ("workspaces", "layout"),
        ("change", "changes"),
    ] {
        let value = typed.to_owned();
        let advice = advice(&UsageReason::InvalidValue {
            context: UsageContext::Literal("orchbee --skill"),
            option: "--skill",
            value,
            expected: ExpectedValue::GuideTopic,
        });
        assert_eq!(advice.candidates, [meant], "{typed}");
    }
    let misplaced = advice(&UsageReason::MisplacedFlag {
        context: UsageContext::Path("panel split"),
        flag: "--skill",
    });
    assert_eq!(misplaced.candidates, ["orchbee --skill layout"]);
}

#[test]
fn a_guessed_option_stays_inside_the_scope_of_its_command() {
    let agent_start = UsageContext::Path("agent start");
    for (context, typed, meant) in [
        (UsageContext::Root, "--hlep", "--help"),
        (UsageContext::Root, "--sesion", "--session"),
        (UsageContext::Root, "--machne", "--machine"),
        (UsageContext::Path("agent get"), "--formt", "--format"),
        (
            UsageContext::Path("terminal list"),
            "--formt=json",
            "--format",
        ),
        (UsageContext::Path("agent list"), "--json", "--format json"),
        (UsageContext::Path("agent read"), "-n", "--lines"),
        (agent_start, "--prompt", "--task"),
        (agent_start, "--title", "--name"),
    ] {
        assert!(
            option(context, typed).contains(&meant.to_owned()),
            "{typed}"
        );
    }
    // `agent get` waits for nothing, so it takes no condition.
    assert!(option(UsageContext::Path("agent get"), "--for").is_empty());
    for typed in ["-x", "-x=value"] {
        assert!(option(UsageContext::Root, typed).is_empty(), "{typed}");
        assert!(option(UsageContext::Path("agent"), typed).is_empty());
    }
    assert!(option(UsageContext::Root, &format!("--{}", "x".repeat(65))).is_empty());
    assert!(option(UsageContext::Root, "--hélp").is_empty());
    assert!(option(UsageContext::Root, "--fo").len() <= 3);
}

#[test]
fn a_stray_word_becomes_the_label_where_the_command_takes_one() {
    let stray = |path, value: &str| {
        advice(&UsageReason::UnexpectedArgument {
            context: UsageContext::Path(path),
            value: value.to_owned(),
        })
        .candidates
    };
    assert_eq!(stray("tab rename", "main"), ["--label main"]);
    assert_eq!(stray("project create", "demo"), ["--label demo"]);
    assert!(stray("terminal list", "x").is_empty());
}

#[test]
fn a_guessed_value_becomes_the_one_the_grammar_takes() {
    let value = |expected, value: &str| {
        advice(&UsageReason::InvalidValue {
            context: UsageContext::Root,
            option: "<value>",
            value: value.to_owned(),
            expected,
        })
        .candidates
        .pop()
    };
    for (typed, key) in [
        ("Enter", "enter"),
        ("arrow-down", "down"),
        ("C-c", "ctrl+c"),
        ("^C", "ctrl+c"),
        ("ctrl-shift-Tab", "ctrl+shift+tab"),
    ] {
        assert_eq!(value(ExpectedValue::SendKey, typed).as_deref(), Some(key));
    }
    assert_eq!(value(ExpectedValue::SendKey, "nothing"), None);
    assert_eq!(value(ExpectedValue::SendKey, "ctrl+"), None);
    let until = |typed| value(ExpectedValue::AgentWaitUntil, typed);
    assert_eq!(until("finished").as_deref(), Some("done"));
    assert_eq!(until("Idle").as_deref(), Some("idle"));
    let timeout = |typed| value(ExpectedValue::AgentWaitTimeout, typed);
    assert_eq!(timeout("10m").as_deref(), Some("600000"));
    assert_eq!(timeout("90 s").as_deref(), Some("90000"));
    assert_eq!(timeout("9999999999999999h"), None);
    assert_eq!(timeout("soon"), None);
}
