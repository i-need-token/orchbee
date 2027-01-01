//! Released native images on a real file system, as the system that runs the test writes paths.
use super::{super::identify, FileResolver, file_answer, resolve_with};
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
};
use std::{env::consts::EXE_SUFFIX, path::PathBuf};

/// A folder under the system temporary directory, removed on drop.
struct Scratch(PathBuf);

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// The name `pi` alone proves nothing, and the package beside the program does, wherever its release
/// archive was unpacked.
#[test]
fn a_released_pi_is_proven_by_the_package_beside_it() {
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let scratch = Scratch(std::env::temp_dir().join(format!(
        "orchbee-released-images-{:032x}",
        u128::from_le_bytes(nonce)
    )));
    let resolver = FileResolver::spawn(file_answer).unwrap();
    let provider = |folder: &str, package: Option<&str>| {
        let folder = scratch.0.join(folder);
        std::fs::create_dir_all(&folder).unwrap();
        if let Some(package) = package {
            std::fs::write(folder.join("package.json"), package).unwrap();
        }
        let image = folder.join(format!("pi{EXE_SUFFIX}"));
        let process = |pid: u32, parent_pid, image: &str, line: &str| TerminalProcess {
            pid,
            parent_pid,
            creation_time: u64::from(pid),
            console: TerminalProcessConsole::Attached,
            image: Some(image.into()),
            command_line: Some(line.into()),
            current_directory: None,
        };
        let sample = TerminalProcessInfo {
            attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
            terminal_id: TerminalId::from_bytes([2; 16]).unwrap(),
            launch_kind: None,
            resume_evidence: Default::default(),
            root_pid: 10,
            processes: vec![
                process(10, None, "/bin/zsh", "-zsh"),
                process(20, Some(10), image.to_str().unwrap(), "pi --session x"),
            ],
        };
        assert_eq!(identify(&sample, None), None);
        identify(&resolve_with(&resolver, &sample)?, None).map(|run| run.provider)
    };
    let pi = |name: &str| format!(r#"{{"name":"{name}","version":"1.12.0"}}"#);
    for name in [
        "@earendil-works/pi-coding-agent",
        "@mariozechner/pi-coding-agent",
    ] {
        assert_eq!(
            provider(name, Some(&pi(name))),
            Some(AgentReportProvider::Pi)
        );
    }
    for (folder, package) in [
        ("bare", None),
        ("namesake", Some(pi("pi"))),
        ("outside", Some(pi("x/../@earendil-works/pi-coding-agent"))),
        ("text", Some("pi".to_owned())),
    ] {
        assert_eq!(provider(folder, package.as_deref()), None, "{folder}");
    }
}
