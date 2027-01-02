"""Update scenarios, each in its own sandbox. Usage: matrix.py <scenario> <name> [args...]"""

import json
import re
import sys
import threading
import time

sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
import ob

EVENTS = (r"terminal-move|keeper-|\"host-|session-restart|handover|successor|fallback|recover|worker-lost|worker-replaced"
          r"|\"level\":\"(error|warning)\"")


def report(sb, since, target, ok):
    sb.say("status:", sb.brief(sb.status()))
    sb.check_programs(since)
    for t in sb.terms:
        if t["mode"] not in ("noread",):
            sb.say("  input", t["n"], t["mode"], sb.ping(t))
    show_events(sb)
    left = {v: r for v, r in sb.summary().items() if v != f"beta.{target}"}
    sb.say("RESULT", "clean" if ok else "NOT CLEAN", "left of other versions:", json.dumps(left))


def show_events(sb, pattern=EVENTS, limit=60):
    rows = []
    for _, line in sb.events(pattern):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        rows.append(f"{d['time'][14:23]} {d['level'][:4]} {d['role']}#{d['pid']} {d['event']} {json.dumps(d['fields'])[:230]}")
    for row in rows[-limit:]:
        sb.say("   ev", row)


def update(sb, a, b, modes, timeout=150, before=None):
    sb.install(a)
    sb.start()
    for mode in modes:
        sb.open(*mode.split("=", 1))
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    if before:
        before(sb)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, timeout)
    report(sb, since, b, ok)
    return ok


def plain(sb, a, b, modes="echo,tick,tui,child", timeout="120"):
    update(sb, a, b, modes.split(","), int(timeout))


def restart(sb, a, b, modes="echo,tick,tui,child", timeout="50"):
    """Activates b, then has a person run the new version's `server restart`."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    began = time.time()
    # As a window or a plain console starts it: outside every Job, unlike this harness's shell.
    ob.outside_job(sb.env(), [str(sb.client()), "server", "restart"], sb.root / "work")
    while time.time() - began < 60 and not sb.events(r'"event":"server-restart-finished"'):
        time.sleep(0.2)
    ended = sb.events(r'"event":"server-restart-finished"')
    sb.say(f"server restart finished after {time.time() - began:.1f}s:", ended[-1][1][-120:] if ended else "no")
    if not ended or '"status":0' not in ended[-1][1]:
        timeout = "2"
    ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b, ok)


def typing(sb, a, b, every="1.0", timeout="60"):
    """A person who types into one terminal more often than every two seconds."""
    stop = threading.Event()
    sent = []

    def before(sb):
        def run():
            n = 0
            while not stop.is_set():
                n += 1
                t = time.time()
                code, doc = sb.doc("terminal", "send", sb.terms[0]["id"], "--text", f"typed-{n}", "--enter")
                sent.append((n, code, time.time() - t, json.dumps(doc.get("result") or doc)[:400]))
                stop.wait(float(every))
        threading.Thread(target=run, daemon=True).start()
    try:
        update(sb, a, b, ["echo", "echo"], int(timeout), before)
    finally:
        stop.set()
    pids, last, gap, other = sb.beats(sb.terms[0])
    got = [int(x.split("-")[1]) for x in other if x.startswith("line typed-")]
    sb.say("typed lines sent", len(sent), "received", len(got), "twice or out of order:", got != sorted(set(got)))
    for n, code, took, doc in sent:
        if n not in got or code != 0 or took > 0.8:
            sb.say(f"  typed-{n}: exit {code}, {took:.2f}s, received {n in got}: {doc}")


def killing(sb, a, b, role, when, modes="echo,tick,tui,echo,echo", timeout="100", times="1"):
    """Ends one process the first time it is seen: `role` like new:server, old:host, helper; `when`
    is a delay in seconds after it appeared or `moved:N`, after N terminals moved."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    since = time.time()
    side, _, what = role.partition(":")
    left = [int(times)]
    done = threading.Event()

    def version(v):
        return (v == f"beta.{b}") == (side == "new")

    def run():
        killed = set()
        while not done.is_set() and left[0]:
            found = [(r, pid, c) for v, rows in sb.orchbee().items() if version(v) for r, pid, c in rows
                     if (r == what or r.startswith("client --" + what)) and pid not in killed]
            if when.startswith("moved:"):
                moved = len(sb.events(r'"event":"terminal-moved"'))
                if moved < int(when.split(":")[1]):
                    time.sleep(0.05)
                    continue
            if not found:
                time.sleep(0.02)
                continue
            if not when.startswith("moved:"):
                time.sleep(float(when))
            r, pid, created = found[0]
            ended = ob.end_exact(pid, created, sb.root)
            killed.add(pid)
            left[0] -= 1
            sb.say(f"*** ended {side} {r}#{pid}: {ended}")
    thread = threading.Thread(target=run, daemon=True)
    if side == "old":
        sb.install(b)
        thread.start()
    else:
        thread.start()
        sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    done.set()
    if not ok and not any(r == "server" for rows in sb.orchbee().values() for r, _, _ in rows):
        # What the next window, TUI or command start does.
        sb.say("no Server runs; a person opens Orchbee again")
        sb.start()
        ok, _ = sb.wait_moved(b, 45)
    report(sb, since, b, ok)


def sessions(sb, a, b, count="3", timeout="120"):
    """Several Sessions of one data root, each with two terminals, updated together."""
    sb.install(a)
    each = []
    for n in range(int(count)):
        s = ob.Sandbox(sb.name, session=f"s{n}")
        s.root, s.t0, s.log = sb.root, sb.t0, sb.log
        s.start()
        s.open("echo", via=None)
        s.terms[-1]["record"] = s.terms[-1]["record"]
        each.append(s)
        # The probe's record is named after the terminal's number, so give each Session its own.
        (sb.root / "work" / f"t1-echo.log").rename(sb.root / "work" / f"s{n}.log") if False else None
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    for s in each:
        s.say(s.session, "status:", s.brief(s.status()))
        s.check_programs(since)
        for t in s.terms:
            s.say("  input", s.session, s.ping(t))
    show_events(sb)
    left = {v: r for v, r in sb.summary().items() if v != f"beta.{b}"}
    sb.say("RESULT", "clean" if ok else "NOT CLEAN", "left of other versions:", json.dumps(left))


def chain(sb, versions, modes="echo,midseq", wait="25"):
    """One update after the other, `wait` seconds apart, whatever the last one has finished."""
    versions = versions.split("-")
    sb.install(versions[0])
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2.5)
    since = time.time()
    ok = False
    for v in versions[1:]:
        running = max((int(x[5:]) for x, rows in sb.orchbee().items() for r, _, _ in rows if r == "server"), default=99)
        sb.install(v)
        if running <= 30:
            # A Server before beta.31 never moves by itself; the new version's window restarts it.
            ob.outside_job(sb.env(), [str(sb.client()), "server", "restart"], sb.root / "work")
        ok, _ = sb.wait_moved(v, float(wait))
        sb.say("status:", sb.brief(sb.status()))
        # A new terminal after each update needs that version's own Host.
        sb.open("echo")
    report(sb, since, versions[-1], ok)


def pick(sb, b, role):
    """The one process `role` (new:host, old:keeper, ...) names now, as (role, pid, created)."""
    side, _, what = role.partition(":")
    for v, rows in sb.orchbee().items():
        if (v == f"beta.{b}") == (side == "new"):
            for r, pid, created in rows:
                if r == what:
                    return r, pid, created
    return None


def freezing(sb, a, b, role, when, secs="5", modes="echo,tick,tui,echo", timeout="75"):
    """Stops one process for `secs` seconds and lets it go on, as a loaded or sleeping computer does.
    `when`: `open`, while a terminal opens before the update; `moved:N`; `event:<name>` of the new
    version's processes; or seconds after it appeared. `role` may be `all`."""
    sb.install(a)
    sb.start()
    modes = modes.split(",")
    for mode in modes[:-1]:
        sb.open(*mode.split("=", 1))

    def freeze():
        rows = [r for rows in sb.orchbee().values() for r in rows if "OpenConsole" not in r[0]] if role == "all" else [pick(sb, b, role)]
        if not rows or rows[0] is None:
            return False
        done = [ob.suspend_exact(pid, created, sb.root) for _, pid, created in rows]
        sb.say(f"*** stopped {role} {[(r, pid) for r, pid, _ in rows]} {done}")
        return rows

    def thaw(rows):
        time.sleep(float(secs))
        for _, pid, created in rows:
            ob.suspend_exact(pid, created, sb.root, resume=True)
        sb.say(f"*** {role} goes on after {secs}s")

    if when == "open":
        rows = freeze()
        threading.Thread(target=thaw, args=(rows,), daemon=True).start()
        t = time.time()
        sb.open(*modes[-1].split("=", 1))
        sb.say(f"a terminal opened meanwhile in {time.time() - t:.1f}s")
        time.sleep(float(secs) + 3)
        sb.say("status before the update:", sb.brief(sb.status()))
    else:
        sb.open(*modes[-1].split("=", 1))
    time.sleep(2.5)
    since = time.time()
    done = threading.Event()

    def run():
        while not done.is_set():
            if when.startswith("moved:"):
                count, _, later = when.split(":")[1].partition("+")
                due = len(sb.events(r'"event":"terminal-moved"')) >= int(count)
                if due and later:
                    time.sleep(float(later))
            elif when.startswith("event:"):
                due = any(f'"version":"0.1.0-beta.{b}"' in l or True for _, l in sb.events('"event":"' + when.split(":")[1] + '"')
                          if f"beta.{b}" in json.dumps(sb.summary()))
            else:
                due = pick(sb, b, role) is not None
                if due:
                    time.sleep(float(when))
            if due:
                rows = freeze()
                if rows:
                    thaw(rows)
                    return
            time.sleep(0.03)

    if when != "open":
        threading.Thread(target=run, daemon=True).start()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    done.set()
    report(sb, since, b, ok)


def lastresort(sb, a, b, modes="midseq,echo,tick,tui,imagehalf", wait="14", timeout="40"):
    """One terminal cannot move. Then its old Host is ended: does the new version take over all of its programs?"""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, float(wait))
    sb.say("status:", sb.brief(sb.status()))
    host = pick(sb, b, "old:host")
    if ok or not host:
        sb.say("nothing was stuck")
    else:
        sb.say(f"*** ended the old Host #{host[1]}:", ob.end_exact(host[1], host[2], sb.root))
        ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b, ok)
    for t in sb.terms:
        sb.say("  screen", t["n"], t["mode"], sb.screen(t, 3))


def starving(sb, a, b, burners="6", modes="echo,tick,tui,child,echo", timeout="110"):
    """Every process of the sandbox on one processor that `burners` busy programs share."""
    import subprocess
    k = ob.k32
    k.SetProcessAffinityMask.argtypes = [ob.w.HANDLE, ob.ctypes.c_size_t]
    k.OpenProcess.restype = ob.w.HANDLE
    mask = 1 << (hash(sb.name) % 8 + 12)

    def confine():
        for p in sb.mine(commands=True):
            handle = k.OpenProcess(0x0200 | 0x1000, False, p["pid"])
            if handle:
                k.SetProcessAffinityMask(handle, mask)
                k.CloseHandle(handle)

    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    stop = threading.Event()

    def loop():
        while not stop.is_set():
            confine()
            stop.wait(0.05)
    threading.Thread(target=loop, daemon=True).start()
    burning = [subprocess.Popen([ob.PY, "-I", "-c", f"import ctypes,time\nk=ctypes.WinDLL('kernel32')\nk.GetCurrentProcess.restype=ctypes.c_void_p\nk.SetProcessAffinityMask.argtypes=[ctypes.c_void_p,ctypes.c_size_t]\nk.SetProcessAffinityMask(k.GetCurrentProcess(),{mask})\nend=time.time()+170\nwhile time.time()<end: pass"], creationflags=0x08000000) for _ in range(int(burners))]
    try:
        time.sleep(2.5)
        since = time.time()
        sb.install(b)
        ok, _ = sb.wait_moved(b, int(timeout))
        report(sb, since, b, ok)
    finally:
        stop.set()
        for each in burning:
            each.kill()


def console(sb, pid, what="read", *text):
    import subprocess
    done = subprocess.run([ob.PY, "-I", "-X", "utf8", str(ob.SP / "scripts" / "conio.py"), what, str(pid), *text],
                          capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=0x08000000, timeout=20)
    return done.stdout.splitlines()


def tuis(sb):
    """This sandbox's TUI processes: Clients started without an internal command."""
    return [(v, pid, created) for v, rows in sb.orchbee().items() for r, pid, created in rows
            if r.startswith("client ") and not r.startswith("client --")]


def withtui(sb, a, b, modes="echo,tick,tui", timeout="60", extra=""):
    """A TUI of version a stays open through the update."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    entry = sb.root / "store" / "bin" / "orchbee.exe"
    launcher = ob.outside_job(sb.env(), [str(entry if entry.exists() else sb.client())], sb.root / "work")
    time.sleep(6)
    before = tuis(sb)
    sb.say("TUI before:", before, "started through", entry.name if entry.exists() else "the client", launcher)
    if before:
        for line in console(sb, before[0][1])[:12]:
            sb.say("   |", line)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    time.sleep(3)
    after = tuis(sb)
    sb.say("TUI after:", after)
    for v, pid, _ in after[:1]:
        for line in console(sb, pid):
            sb.say("   |", line)
    report(sb, since, b, ok)


def pasting(sb, a, b, mode="rawnoread", size="20000", timeout="35"):
    """A long paste waits in a terminal whose program does not read for now; other terminals are idle."""
    def before(sb):
        text = "p" * int(size)
        t = time.time()
        done = sb.run(sb.client(), "terminal", "send", sb.terms[0]["id"], "--stdin", "--format", "json", stdin=text)
        if done.returncode != 0:
            sb.say("stdin send:", done.returncode, done.stdout[:300], done.stderr[:300])
            for n in range(0, len(text), 2000):
                code, doc = sb.doc("terminal", "send", sb.terms[0]["id"], "--text", text[n:n + 2000])
                if code != 0:
                    sb.say(f"  at {n}: exit {code}", json.dumps(doc.get("result") or doc)[:300])
                    break
        sb.say(f"pasted {size} in {time.time() - t:.1f}s")
        time.sleep(2.5)
    update(sb, a, b, [mode, "echo", "tick"], int(timeout), before)


def afterwards(sb, a, b, c, kind, role, when, modes="echo,tick,tui,echo", wait="22", timeout="40"):
    """A fault during a -> b leaves terminals behind; does the next update b -> c, without a fault, heal it?"""
    if kind == "freeze":
        freezing(sb, a, b, role, when, "6", modes, wait)
    else:
        killing(sb, a, b, role, when, modes, wait)
    sb.say("======== next update", b, "->", c)
    since = time.time()
    sb.install(c)
    ok, _ = sb.wait_moved(c, int(timeout))
    report(sb, since, c, ok)


def main():
    scenario, name, *args = sys.argv[1:]
    prod = ob.production()
    sb = ob.Sandbox(name).create()
    try:
        globals()[scenario](sb, *args)
    except Exception as error:  # noqa: BLE001
        sb.say("EXCEPTION", type(error).__name__, str(error)[:1500])
        show_events(sb)
    finally:
        sb.say("installed Orchbee's core processes unchanged:", prod == ob.production())
        sb.cleanup()
        (ob.SP / "results").mkdir(exist_ok=True)
        (ob.SP / "results" / f"{name}.txt").write_text("\n".join(sb.log), "utf-8")


if __name__ == "__main__":
    main()
