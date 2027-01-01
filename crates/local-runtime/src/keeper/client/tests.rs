//! How long a Keeper that takes the connection but answers nothing is waited for, over a real
//! socket.
use super::{KEEPER_REPLY_BOUND, KeeperClient};
use orchbee_local_ipc::LocalStream;
use std::time::{Duration, Instant};

/// A person's new terminal waits for the Keeper inside its own request, whose room ends long before
/// the Keeper's reply bound does.
#[test]
fn a_silent_keeper_is_waited_for_only_as_long_as_the_caller_can_spare() {
    let (stream, _silent) = LocalStream::pair().expect("connect two ends");
    let mut client = KeeperClient {
        stream,
        next_id: 1,
        reexec: false,
        answer_by: None,
    };
    let by = Instant::now() + Duration::from_millis(100);
    client.answer_by(Some(by));
    assert!(client.status().is_err());
    assert!(Instant::now() < by + KEEPER_REPLY_BOUND / 2);
}
