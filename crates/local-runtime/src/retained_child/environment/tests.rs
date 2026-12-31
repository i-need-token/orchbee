//! Which variables of its parent a Server, Worker, Host or Keeper starts with.
use super::for_child;
use std::ffi::{OsStr, OsString};

fn inherited(names: &[&str]) -> Vec<(OsString, OsString)> {
    names
        .iter()
        .map(|name| ((*name).into(), "parent".into()))
        .collect()
}

/// Production: a Server that an Agent started handed that run's marks to every terminal, so each
/// `claude` opened there went out as the Agent SDK. What a person chose stays, though it shares the
/// prefix.
#[test]
fn a_session_started_inside_a_claude_code_run_keeps_the_persons_settings_and_none_of_its_marks() {
    let settings = [
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_BASE_URL",
        "CLAUDE_CODE_EFFORT_LEVEL",
        "CLAUDE_CODE_MAX_OUTPUT_TOKENS",
        "CLAUDE_CODE_OAUTH_TOKEN",
        "CLAUDE_CODE_USE_BEDROCK",
        "CLAUDE_CONFIG_DIR",
        "HOME",
    ];
    let marks = [
        "CLAUDECODE",
        "CLAUDE_CODE_ENTRYPOINT",
        "CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST",
        "CLAUDE_CODE_SESSION_ID",
        "CLAUDE_EFFORT",
    ];
    let parent = inherited(&[settings.as_slice(), marks.as_slice(), &["PATH"]].concat());
    let given = OsStr::new("/given/bin");
    let child = for_child(parent.into_iter(), Some(given));
    let mut expected = inherited(&settings);
    expected.push(("PATH".into(), given.to_owned()));
    assert_eq!(child, expected);
}

/// `git commit` in a terminal ended with an empty message, since the run that started the Session
/// had set `GIT_EDITOR=true` for its own commands. An editor the person chose stays, and so does
/// that value where no run set it.
#[test]
fn a_run_takes_back_only_the_editor_it_set_itself() {
    let editor = |run: &[&str], value: &str| {
        let mut parent = inherited(run);
        parent.push(("GIT_EDITOR".into(), value.into()));
        let child = for_child(parent.into_iter(), None);
        child.into_iter().any(|(name, _)| name == "GIT_EDITOR")
    };
    assert!(!editor(&["CLAUDECODE"], "true"));
    assert!(editor(&["CLAUDECODE"], "vim"));
    assert!(editor(&[], "true"));
}
