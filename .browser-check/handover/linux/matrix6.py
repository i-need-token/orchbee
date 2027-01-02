"""What a lost Host's terminals show again, with journals. Usage: matrix6.py <scenario> <name> [args...]"""
import json, os, re, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matrix, ob
from matrix import *  # noqa: F401,F403


def read(sb, term, source="recent"):
    code, doc = sb.doc("terminal", "read", term["id"], "--source", source, "--lines", "1000")
    if code != 0:
        sb.say("   a read of", term["n"], term["mode"], "failed:", code, json.dumps(doc)[:420])
    try:
        return [x.rstrip() for x in doc["result"]["content"]["text"].splitlines()] if code == 0 else [f"exit {code}"]
    except (KeyError, TypeError):
        return [f"exit {code}: {json.dumps(doc)[:200]}"]


def ticks(rows):
    return [int(m.group(1)) for m in (re.match(r"tick (\d+)$", r) for r in rows) if m]


def kept(before, now):
    """Whether `now` still shows what `before` did, up to the oldest rows that newer ones pushed out of reach."""
    while before and not before[-1]:
        before = before[:-1]
    if not before:
        return False
    return any(now[:len(before) - shift] == before[shift:] for shift in range(0, min(80, len(before))))


def hosts(sb, version=None):
    return [(v, pid, c) for v, rows in sb.orchbee().items() for r, pid, c in rows
            if r == "host" and (version is None or v == f"beta.{version}")]


def compare(sb, first, label):
    good = True
    for t in sb.terms:
        now = read(sb, t, "visible" if t["mode"] == "flood" else "recent")
        if t["mode"] == "tick":
            seen = ticks(now)
            holes = [(x, y) for x, y in zip(seen, seen[1:]) if y != x + 1]
            old = [x for x in seen if x <= first[t["n"]]]
            # The command line reads 1000 rows at most, so an old number may be out of its reach.
            fine = not holes and (bool(old) or len(seen) >= 990)
            sb.say(f"  screen {label}", t["n"], "tick", "KEPT" if fine else "LOST",
                   f"{len(seen)} ticks shown, {len(old)} from before, holes {holes[:4]}, last {seen[-1:]}")
        elif t["mode"] == "flood":
            # Its history runs out of reach at once: what is shown must be whole lines of one block's order.
            seen = [int(m.group(1)) for m in (re.match(r"flood (\d+) x{60}$", r) for r in now) if m]
            odd = [r for r in now if r and not re.match(r"flood \d+ x{60}$", r)]
            holes = [(x, y) for x, y in zip(seen, seen[1:]) if y != (x + 1) % 200]
            fine = len(seen) > 20 and not holes and len(odd) <= 1
            sb.say(f"  screen {label}", t["n"], "flood", "WHOLE" if fine else "HOLES", f"{len(seen)} lines, holes {holes[:5]}, other {odd[:3]}")
        elif t["mode"] == "tui":
            shown = read(sb, t, "visible")
            fine = any("tui frame" in x for x in shown) and sum(x.startswith("row ") for x in shown) >= 15
            sb.say(f"  screen {label}", t["n"], "tui", "WHOLE" if fine else "NOT WHOLE", shown[:3])
        else:
            fine = kept(first[t["n"]], now)
            sb.say(f"  screen {label}", t["n"], t["mode"], "KEPT" if fine else "LOST",
                   "" if fine else f"was {first[t['n']][:3]}…{first[t['n']][-3:]} now {now[:3]}…{now[-3:]}")
        good = good and fine
    return good


def begin(sb, a):
    """A built version needs an installed one under it on Windows."""
    if int(a) > 38 and os.name == "nt":
        sb.install("38")
    sb.install(a)


def snapshot(sb):
    first = {}
    for t in sb.terms:
        rows = read(sb, t)
        first[t["n"]] = (ticks(rows) or [0])[-1] if t["mode"] == "tick" else rows
    return first


def dropped(sb):
    for path in sorted((sb.root / "home").rglob("*.jsonl")):
        for line in path.read_text("utf-8", errors="replace").splitlines():
            if "move-screen-dropped" in line or "move-failed" in line:
                sb.say("   host", line[:300])


def answer(sb, limit):
    """Seconds until every terminal with a reader answers a line again, or None."""
    t = time.time()
    waiting = [x for x in sb.terms if x["mode"] in ("echo", "scroll", "child", "zh", "longseq")]
    while waiting and time.time() - t < limit:
        left = []
        for x in waiting:
            begun = time.time()
            took, code = sb.ping(x)
            if took is None:
                sb.say(f"   a line typed into {x['n']} {begun - t:.1f}s after the strike did not arrive:", str(code)[:330])
                left.append(x)
        waiting = left
    return None if waiting else time.time() - t


def lost(sb, a, how="kill", b="", when="", times="1", modes="echo,tick=0.05,tui,scroll=3000,zh,child", limit="90", then=""):
    """The Host of `a` ends (`kill`) or stands still for good (`stop`), `times` times; with `b`, that
    version is installed first and the old Host is struck once `when` (moved:N or seconds) is due;
    `kill:new` strikes the new one and `kill:both` both."""
    how, _, side = how.partition(":")
    b, when = b.strip("-"), when.strip("-")
    begin(sb, a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    for t in sb.terms:
        if t["mode"] in ("echo", "child"):
            for n in range(3):
                sb.ping(t, f"before-{n}")
    time.sleep(4)
    first = snapshot(sb)
    since = time.time()
    if b:
        sb.install(b)
        while time.time() - since < 60:
            if when.startswith("moved:"):
                if len(sb.events(r'"event":"terminal-moved"')) >= int(when.split(":")[1]):
                    break
            elif time.time() - since >= float(when or 0) and hosts(sb, a):
                break
            time.sleep(0.02)
    good = True
    for turn in range(int(times)):
        found = hosts(sb, {'': a if b else None, 'new': b, 'both': None}[side])
        for v, pid, c in found:
            if how == "kill":
                sb.say(f"*** ended the Host #{pid} of {v}:", ob.end_exact(pid, c, sb.root))
            else:
                sb.say(f"*** stopped the Host #{pid} of {v} for good:", ob.suspend_exact(pid, c, sb.root))
        t = time.time()
        took = answer(sb, float(limit))
        sb.say(f"every program answers again after {took:.1f}s" if took else f"NOT answered within {limit}s",
               "the struck Hosts still run:", [ob.alive(pid, c) for _, pid, c in found])
        time.sleep(1.5)
        good = compare(sb, first, f"after {turn + 1}") and good and took is not None
        time.sleep(3)
    ok = True
    if b:
        ok, _ = sb.wait_moved(b, 90)
        good = compare(sb, first, "at the end") and good
    if then:
        time.sleep(3)
        first = snapshot(sb)
        sb.say("======== next update", b or a, "->", then)
        since = time.time()
        sb.install(then)
        ok, _ = sb.wait_moved(then, 90)
        good = compare(sb, first, "after the next update")
    dropped(sb)
    report(sb, since, then or b or a, ok and good)


def refuse(sb, a, b, modes="longseq,echo,tick=0.05,tui", timeout="240"):
    """One program stays inside a sequence too long to carry, so its Host refuses it for ever."""
    begin(sb, a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(4)
    first = snapshot(sb)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, float(timeout))
    time.sleep(2)
    good = compare(sb, first, "at the end")
    dropped(sb)
    report(sb, since, b, ok and good)


def keeps(sb, a, b, modes="echo,tick=0.05,tui,scroll=3000,zh,child,image", timeout="120"):
    """A plain update, and whether every terminal still shows the same."""
    begin(sb, a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(4)
    first = snapshot(sb)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, float(timeout))
    good = compare(sb, first, "at the end")
    dropped(sb)
    report(sb, since, b, ok and good)


def speed(sb, a, megabytes="64", kinds="plain,color,wide", rounds="3"):
    """How long a program takes to write so much output, alone in its terminal."""
    begin(sb, a)
    sb.start()
    for kind in kinds.split(","):
        sb.open("burst", f"{kind}:{megabytes}:{rounds}")
        record = sb.terms[-1]["record"]
        t = time.time()
        while time.time() - t < 200 and "bursts done" not in record.read_text("utf-8", errors="replace"):
            time.sleep(0.5)
        took = [float(x) for x in re.findall(r"burst \d+ took ([0-9.]+)", record.read_text("utf-8", errors="replace"))]
        sb.say(f"SPEED beta.{a} {kind}: {megabytes} MB in", took, "s; best", f"{int(megabytes) / min(took):.0f} MB/s" if took else "none")
    sb.say("RESULT clean")


def memory(sb, a, wait="12"):
    """What the Host and the Keeper take with nothing open and with ordinary terminals, in MB."""
    begin(sb, a)
    sb.start()
    def take(label):
        time.sleep(float(wait))
        rows = {}
        for v, found in sb.orchbee().items():
            for r, pid, _ in found:
                if r in ("host", "keeper"):
                    rows[r] = rows.get(r, 0) + ob.footprint(pid)
        sb.say(f"MEMORY beta.{a} {label}:", {k: round(x, 1) for k, x in rows.items()}, "sum", round(sum(rows.values()), 1))
    sb.open("echo")
    take("one idle shell")
    for _ in range(4):
        sb.open("echo")
    take("five idle shells")
    for _ in range(2):
        sb.open("tui")
    take("and two full-screen programs")
    for _ in range(2):
        sb.open("scroll", "3000")
    take("and two with 3000 rows of history")
    sb.open("scroll", "60000")
    take("and one with 60000 rows of history")
    sb.say("RESULT clean")


def strikes(sb, a, times="10", modes="flood,tick=0.01,tui,zh,image,scroll=3000", seed="1"):
    """The Host ends again and again at any moment, also while it rebuilds; nothing may be missing."""
    import random
    draw = random.Random(int(seed))
    begin(sb, a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(5)
    first = snapshot(sb)
    since = time.time()
    good = True
    for turn in range(int(times)):
        for _, pid, c in hosts(sb):
            pause = draw.choice([draw.uniform(0, 0.4), draw.uniform(0.4, 3)])
            time.sleep(pause)
            sb.say(f"*** {turn + 1}: ended the Host #{pid} after {pause:.2f}s:", ob.end_exact(pid, c, sb.root))
        t = time.time()
        while time.time() - t < 30 and not hosts(sb):
            time.sleep(0.01)
        if turn % 3 == 2:
            time.sleep(4)
            good = compare(sb, first, f"after {turn + 1}") and good
    time.sleep(6)
    good = compare(sb, first, "at the end") and good
    dropped(sb)
    report(sb, since, a, good)


class Window:
    """A person's window of so many columns and rows with one terminal attached to it."""

    def __init__(self, sb, term, columns, rows):
        import fcntl, pty, struct, termios
        self.sb, self.output, self.last, self.code = sb, 0, b"", None
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(sb.root / "work")
            program = str(sb.client())
            os.execve(program, [program, "terminal", "attach", ob.spelled(program, term["id"]), "--timeout", "120000"], sb.env())
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
        threading.Thread(target=self.drain, daemon=True).start()

    def drain(self):
        while True:
            try:
                got = os.read(self.fd, 65536)
            except OSError:
                return
            if not got:
                return
            self.output += len(got)
            self.last = (self.last + got)[-1500:]
            # What a window answers when it is asked what it is.
            if b"\x1b[c" in got:
                os.write(self.fd, b"\x1b[?62;c")

    def resize(self, columns, rows):
        import fcntl, signal, struct, termios
        if self.alive():
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
            os.kill(self.pid, signal.SIGWINCH)

    def alive(self):
        if self.code is None:
            pid, code = os.waitpid(self.pid, os.WNOHANG)
            if pid:
                self.code = code
                said = re.sub(r"\x1b\[[0-9;?<>=]*[A-Za-z]|\x1b[^\[]", " ", self.last.decode("utf-8", "replace"))
                self.sb.say("   the attached command ended:", os.waitstatus_to_exitcode(code), repr(said[-260:]))
        return self.code is None


def attached(sb, a, how="kill", b="", columns="133", rows="41", mode="page"):
    """A full-screen program in a window of another size: after its Host is lost the picture, which
    the program does not draw again, must stand as it was, and the program must see no other size."""
    begin(sb, a)
    sb.start()
    sb.open(mode)
    sb.open("echo")
    term = sb.terms[0]
    window = Window(sb, term, int(columns), int(rows))
    time.sleep(3)
    window.resize(int(columns) - 20, int(rows) + 4)
    time.sleep(2)
    def sizes():
        return re.findall(r"size (\d+x\d+)", term["record"].read_text("utf-8", errors="replace"))
    def picture():
        return [x for x in read(sb, term, "visible") if not x.startswith("counter")]
    before, seen = picture(), sizes()
    sb.say("the program saw", seen, "and shows", len(before) + 1, "rows; the window has", window.output, "bytes, still there:", window.alive())
    since = time.time()
    if b:
        sb.install(b)
        ok, _ = sb.wait_moved(b, 90)
    else:
        for _, pid, c in hosts(sb):
            sb.say("*** struck the Host:", (ob.end_exact if how == "kill" else ob.suspend_exact)(pid, c, sb.root))
        took = answer(sb, 90)
        sb.say(f"answers again after {took}")
    time.sleep(3)
    after, later = picture(), sizes()
    whole = after == before and len(before) > 20
    sb.say("  screen", 1, mode, "KEPT" if whole else "LOST", "" if whole else [(x, y) for x, y in zip(before, after) if x != y][:4] or (len(before), len(after)))
    sb.say("  the program saw", later, "" if later == seen else "OTHER SIZES", "; the window is still there:", window.alive(), window.output, "bytes")
    counter = [x for x in read(sb, term, "visible") if x.startswith("counter")]
    window.resize(int(columns), int(rows))
    time.sleep(2)
    sb.say("  counter", counter, "; after another resize the program saw", sizes()[-1:], "and shows", len(picture()) + 1, "rows")
    dropped(sb)
    report(sb, since, b or a, whole and later == seen)


if __name__ == "__main__":
    matrix.__dict__.update(lost=lost, refuse=refuse, keeps=keeps, speed=speed, memory=memory, strikes=strikes, attached=attached)
    matrix.main()
