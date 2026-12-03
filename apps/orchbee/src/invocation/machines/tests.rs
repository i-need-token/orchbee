use super::*;
use crate::invocation::{CommandPath, Family, HelpTopic, parse_request};
use std::ffi::OsString;
fn parse(words: &[&str]) -> Result<Request, ParseFailure> {
    parse_request(words.iter().map(OsString::from))
}
#[test]
fn machine_grammar_is_complete_before_any_effect() {
    assert!(matches!(
        parse(&["machine", "list", "--format=json"]).unwrap(),
        Request::Machine {
            command: MachineCommand::List,
            format: OutputFormat::Json
        }
    ));
    assert!(matches!(
        parse(&["machine", "add", "ssh://user@host:22", "--label=工作"]).unwrap(),
        Request::Machine {
            command: MachineCommand::Add {
                color: None,
                install: false,
                ..
            },
            ..
        }
    ));
    let id = "11111111111111111111111111111111";
    for verb in ["enable", "disable"] {
        assert!(parse(&["machine", verb, id]).is_ok());
    }
    assert!(parse(&["machine", "remove", id, "--confirm"]).is_ok());
    assert!(parse(&["machine", "rename", id, "--label", "renamed"]).is_ok());
    assert!(matches!(
        parse(&["machine", "--help"]).unwrap(),
        Request::Help(HelpTopic::Family(Family::Machine))
    ));
    assert!(matches!(
        parse(&["help", "machine", "add"]).unwrap(),
        Request::Help(HelpTopic::Command(CommandPath::MachineAdd))
    ));
    for args in [
        vec!["machine"],
        vec!["machine", "list", "extra"],
        vec!["machine", "list", "--label", "x"],
        vec!["machine", "list", "--json"],
        vec!["machine", "add", "host", "--label", " "],
        vec!["machine", "add", "host;calc", "--label", "x"],
        vec!["machine", "add", "host", "--label", "x", "--label", "y"],
        vec!["machine", "enable", id, "--json"],
        // Removing a machine ends the Session's terminals on it.
        vec!["machine", "remove", id],
    ] {
        assert!(parse(&args).is_err(), "{args:?}");
    }
}
