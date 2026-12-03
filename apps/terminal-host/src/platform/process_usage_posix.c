#if defined(__linux__)
#define _GNU_SOURCE
#endif

#include <errno.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/types.h>
#include <unistd.h>

#if defined(__APPLE__)
#include <libproc.h>
#include <mach/mach_time.h>
#elif defined(__linux__)
#include <fcntl.h>
#else
#error "terminal usage is implemented for Linux and macOS only"
#endif

enum { OB_USAGE_PROCESS_LIMIT = 256 };

/* This fixed ABI is mirrored and asserted in process_usage.zig. */
struct ob_usage {
    uint64_t processor_us;
    uint64_t memory_bytes;
};
_Static_assert(offsetof(struct ob_usage, memory_bytes) == 8, "usage ABI");
_Static_assert(sizeof(struct ob_usage) == 16, "usage size");

/* process_query_posix.c: the PIDs of the session's members, at most the bound;
 * 1 with every member, 2 with the bound's first, 0 when the scan is unavailable. */
int ob_posix_session_members(int session, int32_t *pids, uint32_t *count);

static uint64_t timeval_microseconds(struct timeval value) {
    if (value.tv_sec < 0 || value.tv_usec < 0) return 0;
    return (uint64_t)value.tv_sec * 1000000u + (uint64_t)value.tv_usec;
}

/* The Host's own processor time with that of the children it reaped: a
 * terminal's root and what the root reaped join it when the terminal ends, so
 * the Host's total and its terminals' together only grow. */
static uint64_t own_processor_us(void) {
    struct rusage self, children;
    memset(&self, 0, sizeof(self));
    memset(&children, 0, sizeof(children));
    if (getrusage(RUSAGE_SELF, &self) != 0 || getrusage(RUSAGE_CHILDREN, &children) != 0) return 0;
    return timeval_microseconds(self.ru_utime) + timeval_microseconds(self.ru_stime) +
        timeval_microseconds(children.ru_utime) + timeval_microseconds(children.ru_stime);
}

#if defined(__linux__)

/* Reads one /proc file through the process's directory descriptor, which stays
 * bound to that process: a reaped one reads as gone, never as a PID's next
 * owner. Return 1 read, or 0. */
static int read_proc_text(int directory, const char *name, char *text, size_t capacity) {
    const int file = openat(directory, name, O_RDONLY | O_CLOEXEC);
    if (file < 0) return 0;
    size_t length = 0;
    for (;;) {
        const ssize_t read_length = read(file, text + length, capacity - 1 - length);
        if (read_length < 0 && errno == EINTR) continue;
        if (read_length < 0) {
            (void)close(file);
            return 0;
        }
        if (read_length == 0) break;
        length += (size_t)read_length;
        if (length == capacity - 1) break;
    }
    (void)close(file);
    text[length] = '\0';
    return 1;
}

/* Resident pages less the file-backed and shared ones: the anonymous memory the
 * process alone holds. */
static uint64_t private_pages(int directory) {
    char text[256];
    if (!read_proc_text(directory, "statm", text, sizeof(text))) return 0;
    unsigned long long size = 0, resident = 0, shared = 0;
    if (sscanf(text, "%llu %llu %llu", &size, &resident, &shared) != 3) return 0;
    return resident > shared ? (uint64_t)(resident - shared) : 0;
}

/* A member's processor time with that of the children it reaped, in clock
 * ticks, and its private pages; a PID that left the session or is gone adds
 * nothing. The command name is free text, so the fields follow its last ')'. */
static void add_member(pid_t session, pid_t pid, uint64_t *ticks, uint64_t *pages) {
    char path[32];
    (void)snprintf(path, sizeof(path), "/proc/%d", (int)pid);
    const int directory = open(path, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (directory < 0) return;
    char text[2048];
    if (read_proc_text(directory, "stat", text, sizeof(text))) {
        const char *close_paren = strrchr(text, ')');
        char state = 0;
        long long member_session = 0, child_user = 0, child_system = 0;
        unsigned long long user = 0, system = 0;
        /* state ppid pgrp session, 7 skipped fields, utime stime cutime cstime. */
        if (close_paren != NULL &&
                sscanf(close_paren + 1, " %c %*s %*s %lld %*s %*s %*s %*s %*s %*s %*s %llu %llu %lld %lld",
                    &state, &member_session, &user, &system, &child_user, &child_system) == 6 &&
                member_session == (long long)session) {
            *ticks += (uint64_t)user + (uint64_t)system +
                (child_user > 0 ? (uint64_t)child_user : 0) + (child_system > 0 ? (uint64_t)child_system : 0);
            *pages += private_pages(directory);
        }
    }
    (void)close(directory);
}

static uint64_t page_bytes(void) {
    const long size = sysconf(_SC_PAGESIZE);
    return size > 0 ? (uint64_t)size : 0;
}

/* Return 1 with the usage of the session's members, the bound's first when it
 * holds more, or 0 when they cannot be listed. */
int ob_posix_session_usage(int session, struct ob_usage *usage) {
    usage->processor_us = 0;
    usage->memory_bytes = 0;
    int32_t pids[OB_USAGE_PROCESS_LIMIT];
    uint32_t count = 0;
    if (ob_posix_session_members(session, pids, &count) == 0) return 0;
    const long ticks_per_second = sysconf(_SC_CLK_TCK);
    if (ticks_per_second <= 0) return 0;
    uint64_t ticks = 0, pages = 0;
    for (uint32_t index = 0; index < count && index < OB_USAGE_PROCESS_LIMIT; ++index) {
        add_member((pid_t)session, (pid_t)pids[index], &ticks, &pages);
    }
    usage->processor_us = ticks / (uint64_t)ticks_per_second * 1000000u +
        ticks % (uint64_t)ticks_per_second * 1000000u / (uint64_t)ticks_per_second;
    usage->memory_bytes = pages * page_bytes();
    return 1;
}

int ob_posix_self_usage(struct ob_usage *usage) {
    usage->processor_us = own_processor_us();
    usage->memory_bytes = 0;
    const int directory = open("/proc/self", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (directory < 0) return 1;
    usage->memory_bytes = private_pages(directory) * page_bytes();
    (void)close(directory);
    return 1;
}

#elif defined(__APPLE__)

/* proc_pid_rusage reports processor times in Mach absolute time units, which are
 * nanoseconds on Intel processors and timebase ticks on Apple silicon. */
static uint64_t mach_microseconds(uint64_t units) {
    mach_timebase_info_data_t base = {0, 0};
    if (mach_timebase_info(&base) != KERN_SUCCESS || base.denom == 0) return 0;
    const uint64_t nanoseconds = units / base.denom * base.numer + units % base.denom * base.numer / base.denom;
    return nanoseconds / 1000u;
}

/* A member's processor time with that of the children it reaped, and its
 * physical footprint, as Activity Monitor shows memory. The session is read
 * before and after, so a PID reused meanwhile adds nothing. Return 1, or 0. */
static int member_usage(pid_t session, pid_t pid, uint64_t *units, uint64_t *bytes) {
    if (getsid(pid) != session) return 0;
    struct rusage_info_v2 info;
    memset(&info, 0, sizeof(info));
    if (proc_pid_rusage(pid, RUSAGE_INFO_V2, (rusage_info_t *)&info) != 0) return 0;
    if (getsid(pid) != session) return 0;
    *units = info.ri_user_time + info.ri_system_time + info.ri_child_user_time + info.ri_child_system_time;
    *bytes = info.ri_phys_footprint;
    return 1;
}

int ob_posix_session_usage(int session, struct ob_usage *usage) {
    usage->processor_us = 0;
    usage->memory_bytes = 0;
    int32_t pids[OB_USAGE_PROCESS_LIMIT];
    uint32_t count = 0;
    if (ob_posix_session_members(session, pids, &count) == 0) return 0;
    uint64_t units = 0;
    for (uint32_t index = 0; index < count && index < OB_USAGE_PROCESS_LIMIT; ++index) {
        uint64_t member_units = 0, member_bytes = 0;
        if (member_usage((pid_t)session, (pid_t)pids[index], &member_units, &member_bytes)) {
            units += member_units;
            usage->memory_bytes += member_bytes;
        }
    }
    usage->processor_us = mach_microseconds(units);
    return 1;
}

int ob_posix_self_usage(struct ob_usage *usage) {
    usage->processor_us = own_processor_us();
    usage->memory_bytes = 0;
    struct rusage_info_v2 info;
    memset(&info, 0, sizeof(info));
    if (proc_pid_rusage(getpid(), RUSAGE_INFO_V2, (rusage_info_t *)&info) == 0) {
        usage->memory_bytes = info.ri_phys_footprint;
    }
    return 1;
}

#endif
