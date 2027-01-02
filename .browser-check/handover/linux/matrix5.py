"""A Keeper that hangs for good. Usage: matrix5.py <scenario> <name> [args...]"""
import json, os, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matrix, ob
from matrix import *  # noqa: F401,F403


def keepers(sb):
    return [(v, pid, created) for v, rows in sb.orchbee().items() for r, pid, created in rows if r == "keeper"]


def stop_keeper(sb):
    found = keepers(sb)
    for v, pid, created in found:
        sb.say(f"*** stopped for good: Keeper #{pid} of {v}", ob.suspend_exact(pid, created, sb.root))
    return found


def hung(sb, a, b, when="before", secs="0", modes="echo,tick,tui,child,echo", timeout="120"):
    """The Keeper stops answering, `before` the update or `moved:N` of its moves, for good or for
    `secs` seconds. Everything has to move all the same, and a slow Keeper has to stay."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2.5)
    stopped, done = [], threading.Event()

    def strike():
        found = stop_keeper(sb)
        stopped.extend(found)
        if float(secs):
            time.sleep(float(secs))
            for _, pid, created in found:
                ob.suspend_exact(pid, created, sb.root, resume=True)
            sb.say(f"*** the Keeper goes on after {secs}s")

    def later():
        count = int(when.split(":")[1])
        while not done.is_set():
            if len(sb.events(r'"event":"terminal-moved"')) >= count:
                return strike()
            time.sleep(0.03)

    since = time.time()
    if when == "before":
        threading.Thread(target=strike, daemon=True).start()
        time.sleep(0.5)
    else:
        threading.Thread(target=later, daemon=True).start()
    if b != "-":
        sb.install(b)
        ok, _ = sb.wait_moved(b, float(timeout))
    else:
        ok = False
        while time.time() - since < float(timeout) and not ok:
            time.sleep(1)
            ok = bool(stopped) and not any(ob.alive(pid, created) for _, pid, created in stopped) and len(keepers(sb)) == 1
        sb.say(f"the hung Keeper was replaced: {ok}, after {time.time() - since:.1f}s")
    done.set()
    sb.say("the stopped Keepers still run:", [ob.alive(pid, created) for _, pid, created in stopped], "Keepers now:", keepers(sb))
    if b == "-":
        sb.open("echo")
    report(sb, since, a if b == "-" else b, ok)


def alone(sb, a, secs="75", modes="echo,tick,tui"):
    """The Keeper hangs, then its Host ends, so the Keeper alone holds the programs: it must never be
    ended, and once it goes on everything is recovered."""
    if int(a) > 38 and ob.os.name == "nt":
        sb.install("38")
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2.5)
    since = time.time()
    found = stop_keeper(sb)
    time.sleep(3)
    for v, rows in sb.orchbee().items():
        for r, pid, created in rows:
            if r == "host":
                sb.say(f"*** ended the Host #{pid}:", ob.end_exact(pid, created, sb.root))
    end = time.time() + float(secs)
    while time.time() < end:
        time.sleep(5)
        if not all(ob.alive(pid, created) for _, pid, created in found):
            sb.say("!!! the Keeper that alone holds the programs was ENDED")
            break
    sb.say(json.dumps(sb.summary()))
    sb.check_programs(since)
    for _, pid, created in found:
        sb.say(f"*** the Keeper goes on after {secs}s", ob.suspend_exact(pid, created, sb.root, resume=True))
    t, ok = time.time(), False
    while time.time() - t < 60 and not ok:
        time.sleep(1)
        ok = all(sb.ping(each)[0] is not None for each in sb.terms if each["mode"] == "echo")
    sb.say(f"answers again after {time.time() - t:.1f}s: {ok}")
    report(sb, since, a, ok)


if __name__ == "__main__":
    matrix.__dict__.update(hung=hung, alone=alone)
    matrix.main()
