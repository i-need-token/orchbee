use super::*;

/// Each command or address beside the target and the options it comes to.
#[test]
fn reads_addresses_and_commands() {
    for (text, target, options) in [
        ("user@10.0.0.8", "user@10.0.0.8", ""),
        ("devbox", "devbox", ""),
        ("host:2222", "ssh://host:2222", ""),
        ("user@host:22", "user@host", ""),
        ("ssh://user@host:2222", "ssh://user@host:2222", ""),
        ("2001:db8::1", "ssh://[2001:db8::1]", ""),
        ("ssh -p 2222 user@host", "ssh://user@host:2222", ""),
        (
            "ssh -i ~/.ssh/prod.pem ubuntu@203.0.113.7",
            "ubuntu@203.0.113.7",
            "-i ~/.ssh/prod.pem",
        ),
        (
            "ssh -J me@bastion:2200 user@10.0.0.5",
            "user@10.0.0.5",
            "-J me@bastion:2200",
        ),
        ("ssh -l user -o Port=2222 host", "ssh://user@host:2222", ""),
        ("$ ssh -oPort=2222 host", "ssh://host:2222", ""),
        ("> ssh.exe user@host -p2222", "ssh://user@host:2222", ""),
        ("/usr/bin/ssh -tt -4C user@host", "user@host", "-4 -C"),
        (
            r#"PS C:\Users\me> & "C:\Program Files\OpenSSH\ssh.exe" -i C:\keys\a.pem me@host"#,
            "me@host",
            r"-i C:\keys\a.pem",
        ),
        (
            r#"C:\>ssh -i "C:\My Keys\a.pem" me@host"#,
            "me@host",
            r#"-i "C:\My Keys\a.pem""#,
        ),
        (
            "ssh -p 2222 \\\n  -o 'IdentitiesOnly yes' ^\n `\n user@host",
            "ssh://user@host:2222",
            "-o IdentitiesOnly=yes",
        ),
        ("ssh -p 2222 \\   user@host", "ssh://user@host:2222", ""),
        (
            r#"ssh -o ProxyCommand="nc -x proxy:1080 %h %p" host"#,
            "host",
            r#"-o "ProxyCommand=nc -x proxy:1080 %h %p""#,
        ),
        ("ssh -o StrictHostKeyChecking=no -N -q host", "host", ""),
    ] {
        let read = parse(text).unwrap_or_else(|error| panic!("{text}: {error:?}"));
        assert_eq!(read.target, target, "{text}");
        assert_eq!(options_line(&read.options), options, "{text}");
        assert!(holds(&read.options), "{text}");
        assert!(read.left_out.is_empty(), "{text}");
    }
}

#[test]
fn says_what_it_leaves_out() {
    let read = parse("ssh -A -L 8080:localhost:80 -o ForwardX11=no host uptime -a").unwrap();
    assert_eq!(
        read.left_out,
        [
            LeftOut::Option("-A".into()),
            LeftOut::Option("-L".into()),
            LeftOut::Command,
        ]
    );
}

#[test]
fn says_what_is_wrong() {
    use AddressError as Error;
    for (text, wrong) in [
        ("", Error::Address),
        ("two words", Error::NotSsh),
        ("ssh -p 2222", Error::NoHost),
        ("ssh -p port host", Error::Port),
        ("host:0", Error::Port),
        ("user:secret@host", Error::Password),
        ("ssh -i 'key user@host", Error::Quote),
        ("ssh -Z host", Error::Unknown("-Z".into())),
        (
            "ssh -o Nonsense=1 host",
            Error::Unknown("-o Nonsense".into()),
        ),
        ("ssh -i prod.pem host", Error::RelativePath("-i".into())),
        ("ssh host -p", Error::Value("-p".into())),
        ("ssh -J 'a;rm' host", Error::Value("-J".into())),
    ] {
        assert_eq!(parse(text), Err(wrong), "{text}");
    }
}

/// A release that does not read an option must not connect without one that changes where the
/// connection goes.
#[test]
fn knows_which_options_route() {
    for command in [
        "ssh -J bastion host",
        "ssh -F ~/.ssh/other host",
        "ssh -o HostName=10.0.0.9 host",
        "ssh -o ProxyCommand=none host",
    ] {
        assert!(routes(&parse(command).unwrap().options), "{command}");
    }
    assert!(!routes(
        &parse("ssh -i ~/k -o IdentitiesOnly=yes host")
            .unwrap()
            .options
    ));
}
