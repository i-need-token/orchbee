use super::*;
use std::{thread, time::Duration};

/// The bytes the peer trickles in, one each 40 ms: a second's worth, far past the deadline.
const BYTES: usize = 25;

#[test]
fn byte_progress_cannot_extend_the_original_host_admission_deadline() -> io::Result<()> {
    let (stream, mut peer) = UnixStream::pair()?;
    stream.set_nonblocking(true)?;
    let peer = thread::spawn(move || {
        for _ in 0..BYTES {
            thread::sleep(Duration::from_millis(40));
            if peer.write_all(b"x").is_err() {
                break;
            }
        }
    });
    let started = Instant::now();
    let mut admission = Admission {
        stream,
        deadline: started + Duration::from_millis(100),
    };
    let mut bytes = [0; BYTES];
    assert_eq!(
        admission.read_exact(&mut bytes).unwrap_err().kind(),
        io::ErrorKind::TimedOut
    );
    // Well before the last byte, as a deadline that byte progress extended would end, with room
    // for a busy machine's scheduling.
    assert!(started.elapsed() < Duration::from_millis(500));
    assert_eq!(
        admission.write_all(b"after expiry").unwrap_err().kind(),
        io::ErrorKind::TimedOut
    );
    drop(admission);
    peer.join().unwrap();
    Ok(())
}
