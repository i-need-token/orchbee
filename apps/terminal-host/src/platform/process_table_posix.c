#if defined(__linux__)
#define _GNU_SOURCE
#endif

#include <arpa/inet.h>
#include <errno.h>
#include <limits.h>
#include <netinet/in.h>
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

#if defined(__APPLE__)
#include <libproc.h>
#include <mach/mach_time.h>
#include <sys/proc.h>
#include <sys/proc_info.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/sysctl.h>
#elif defined(__linux__)
#include <dirent.h>
#include <fcntl.h>
#include <sys/syscall.h>
#else
#error "the process table is implemented for Linux and macOS only"
#endif

enum { OB_NAME_BYTES = 32 };

/* These fixed ABIs are mirrored and asserted in process_table_posix.zig. */
struct ob_table_process {
    /* Linux: clock ticks since boot. macOS: microseconds since the Unix epoch. */
    uint64_t start;
    uint64_t processor_us;
    uint64_t memory_bytes;
    int32_t pid;
    int32_t parent_pid;
    int32_t session;
    /* 1 when this user may read what the process holds. */
    uint32_t own;
    /* The kernel's name of the program, which an exec replaces, padded with NUL. */
    char name[OB_NAME_BYTES];
};
_Static_assert(offsetof(struct ob_table_process, name) == 40, "table process ABI");
_Static_assert(sizeof(struct ob_table_process) == 72, "table process size");

struct ob_table_listener {
    /* 0 when no readable process holds the socket. */
    int32_t pid;
    uint16_t port;
    /* 4 or 6; an IPv4 address fills the first four bytes. */
    uint16_t family;
    uint8_t address[16];
};
_Static_assert(sizeof(struct ob_table_listener) == 24, "table listener size");

enum { OB_GONE = 0, OB_READ = 1, OB_MORE = 2, OB_REFUSED = 3 };

static void copy_name(struct ob_table_process *row, const char *name, size_t length) {
    memset(row->name, 0, sizeof(row->name));
    memcpy(row->name, name, length < sizeof(row->name) ? length : sizeof(row->name) - 1);
}

/* The value of `name=` in a block of NUL-terminated strings, copied with its NUL
 * when it fits. Return its length, or 0. */
static uint32_t find_variable(const char *block, size_t size, const char *name, char *out, uint32_t capacity) {
    const size_t name_length = strlen(name);
    const char *cursor = block;
    const char *end = block + size;
    while (cursor < end) {
        const char *terminator = memchr(cursor, '\0', (size_t)(end - cursor));
        const size_t length = (size_t)((terminator == NULL ? end : terminator) - cursor);
        if (length > name_length && cursor[name_length] == '=' && memcmp(cursor, name, name_length) == 0) {
            const size_t value = length - name_length - 1;
            if (value == 0 || value >= capacity) return 0;
            memcpy(out, cursor + name_length + 1, value);
            out[value] = '\0';
            return (uint32_t)value;
        }
        if (terminator == NULL) break;
        cursor = terminator + 1;
    }
    return 0;
}

#if defined(__linux__)

static int open_process(int32_t pid) {
    char path[32];
    (void)snprintf(path, sizeof(path), "/proc/%d", (int)pid);
    return open(path, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
}

/* Reads a whole small file under `directory`, NUL-terminated. Return its length, or -1. */
static ssize_t read_file(int directory, const char *name, char *buffer, size_t capacity) {
    const int file = openat(directory, name, O_RDONLY | O_CLOEXEC);
    if (file < 0) return -1;
    size_t length = 0;
    while (length + 1 < capacity) {
        const ssize_t count = read(file, buffer + length, capacity - 1 - length);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) break;
        length += (size_t)count;
    }
    (void)close(file);
    buffer[length] = '\0';
    return (ssize_t)length;
}

/* The command name is free text, so the fields follow its last ')'. */
static int read_row(int directory, int32_t pid, struct ob_table_process *row) {
    char text[2048];
    if (read_file(directory, "stat", text, sizeof(text)) <= 0) return OB_GONE;
    const char *name = strchr(text, '(');
    const char *fields = strrchr(text, ')');
    char state = 0;
    long long parent = 0, session = 0;
    unsigned long long user = 0, system = 0, start = 0;
    /* state ppid pgrp session, 7 skipped fields, utime stime, 6 skipped fields, starttime. */
    if (name == NULL || fields == NULL || fields < name || sscanf(fields + 1,
            " %c %lld %*s %lld %*s %*s %*s %*s %*s %*s %*s %llu %llu %*s %*s %*s %*s %*s %*s %llu",
            &state, &parent, &session, &user, &system, &start) != 6 || state == 'Z' || state == 'X') {
        return OB_GONE;
    }
    const long ticks = sysconf(_SC_CLK_TCK);
    if (ticks <= 0) return OB_GONE;
    row->start = start;
    row->processor_us = (user + system) * 1000000u / (unsigned long long)ticks;
    row->memory_bytes = 0;
    row->pid = pid;
    row->parent_pid = parent > 0 && parent <= INT_MAX ? (int32_t)parent : 0;
    row->session = session > 0 && session <= INT_MAX ? (int32_t)session : 0;
    copy_name(row, name + 1, (size_t)(fields - name - 1));
    unsigned long long size = 0, resident = 0, shared = 0;
    if (read_file(directory, "statm", text, sizeof(text)) > 0 &&
            sscanf(text, "%llu %llu %llu", &size, &resident, &shared) == 3 && resident > shared) {
        const long page = sysconf(_SC_PAGESIZE);
        row->memory_bytes = page > 0 ? (resident - shared) * (unsigned long long)page : 0;
    }
    row->own = faccessat(directory, "fd", R_OK | X_OK, 0) == 0;
    return OB_READ;
}

int ob_posix_table_process(int32_t pid, struct ob_table_process *row) {
    const int directory = open_process(pid);
    if (directory < 0) return OB_GONE;
    const int result = read_row(directory, pid, row);
    (void)close(directory);
    return result;
}

/* Every PID of this namespace, at most `capacity`. Return OB_READ, OB_MORE when
 * more exist, or OB_GONE when /proc cannot be listed. */
int ob_posix_table_pids(int32_t *pids, uint32_t capacity, uint32_t *count) {
    *count = 0;
    DIR *directory = opendir("/proc");
    if (directory == NULL) return OB_GONE;
    int result = OB_READ;
    for (const struct dirent *entry; (entry = readdir(directory)) != NULL;) {
        char *end = NULL;
        const long value = strtol(entry->d_name, &end, 10);
        if (end == entry->d_name || *end != '\0' || value <= 0 || value > INT_MAX) continue;
        if (*count == capacity) {
            result = OB_MORE;
            break;
        }
        pids[(*count)++] = (int32_t)value;
    }
    (void)closedir(directory);
    return result;
}

/* `name`'s value in the environment the process started with. Return its length, or 0. */
uint32_t ob_posix_table_variable(int32_t pid, const char *name, char *out, uint32_t capacity,
        char *scratch, size_t scratch_bytes) {
    const int directory = open_process(pid);
    if (directory < 0) return 0;
    const ssize_t length = read_file(directory, "environ", scratch, scratch_bytes);
    (void)close(directory);
    return length <= 0 ? 0 : find_variable(scratch, (size_t)length, name, out, capacity);
}

/* The NUL-separated arguments of `pid`, within `scratch`, or NULL when it withholds them. */
const char *ob_posix_table_arguments(int32_t pid, char *scratch, size_t scratch_bytes, size_t *length) {
    const int directory = open_process(pid);
    if (directory < 0) return NULL;
    const ssize_t count = read_file(directory, "cmdline", scratch, scratch_bytes);
    (void)close(directory);
    if (count <= 0) return NULL;
    *length = (size_t)count;
    return scratch;
}

size_t ob_posix_table_scratch_bytes(void) {
    return 1u << 20;
}

struct socket_row {
    unsigned long long inode;
    struct ob_table_listener listener;
};

/* One /proc/net/tcp or tcp6 table. Its addresses are 32-bit words in host order. */
static void read_sockets(const char *path, uint16_t family, struct socket_row *rows, uint32_t capacity, uint32_t *count) {
    FILE *file = fopen(path, "re");
    if (file == NULL) return;
    char line[512];
    while (*count < capacity && fgets(line, sizeof(line), file) != NULL) {
        char address[33];
        unsigned int port = 0, state = 0;
        unsigned long long inode = 0;
        if (sscanf(line, " %*[^:]: %32[0-9A-Fa-f]:%x %*[^ ] %x %*s %*s %*s %*s %*s %llu",
                address, &port, &state, &inode) != 4 || state != 0x0A || port > 65535) continue;
        struct socket_row *row = &rows[*count];
        memset(row, 0, sizeof(*row));
        const size_t words = family == 4 ? 1 : 4;
        if (strlen(address) != words * 8) continue;
        for (size_t index = 0; index < words; ++index) {
            char word[9] = {0};
            memcpy(word, address + index * 8, 8);
            const uint32_t value = (uint32_t)strtoul(word, NULL, 16);
            memcpy(row->listener.address + index * 4, &value, sizeof(value));
        }
        row->inode = inode;
        row->listener.port = (uint16_t)port;
        row->listener.family = family;
        *count += 1;
    }
    (void)fclose(file);
}

static void claim_sockets(int32_t pid, const struct socket_row *sockets, uint32_t socket_count, uint8_t *claimed,
        struct ob_table_listener *rows, uint32_t capacity, uint32_t *count) {
    const int directory = open_process(pid);
    if (directory < 0) return;
    const int descriptors = openat(directory, "fd", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    (void)close(directory);
    if (descriptors < 0) return;
    DIR *listing = fdopendir(descriptors);
    if (listing == NULL) {
        (void)close(descriptors);
        return;
    }
    const uint32_t first = *count;
    for (const struct dirent *entry; (entry = readdir(listing)) != NULL;) {
        char link[64];
        const ssize_t length = readlinkat(dirfd(listing), entry->d_name, link, sizeof(link) - 1);
        unsigned long long inode = 0;
        if (length <= 0) continue;
        link[length] = '\0';
        if (sscanf(link, "socket:[%llu]", &inode) != 1) continue;
        for (uint32_t index = 0; index < socket_count; ++index) {
            if (sockets[index].inode != inode) continue;
            claimed[index] = 1;
            int listed = 0;
            for (uint32_t earlier = first; earlier < *count && !listed; ++earlier) {
                listed = memcmp(rows[earlier].address, sockets[index].listener.address, 16) == 0 &&
                    rows[earlier].port == sockets[index].listener.port;
            }
            if (listed || *count == capacity) continue;
            rows[*count] = sockets[index].listener;
            rows[*count].pid = pid;
            *count += 1;
        }
    }
    (void)closedir(listing);
}

/* The listening TCP sockets the processes `pids` hold; with `unclaimed`, also
 * those none of them holds, as PID 0. At most `capacity` rows. */
void ob_posix_table_listeners(const int32_t *pids, uint32_t pid_count, int unclaimed,
        struct ob_table_listener *rows, uint32_t capacity, uint32_t *count) {
    *count = 0;
    enum { SOCKET_LIMIT = 4096 };
    struct socket_row *sockets = calloc(SOCKET_LIMIT, sizeof(*sockets));
    uint8_t *claimed = calloc(SOCKET_LIMIT, 1);
    uint32_t socket_count = 0;
    if (sockets != NULL && claimed != NULL) {
        read_sockets("/proc/net/tcp", 4, sockets, SOCKET_LIMIT, &socket_count);
        read_sockets("/proc/net/tcp6", 6, sockets, SOCKET_LIMIT, &socket_count);
        for (uint32_t index = 0; index < pid_count && socket_count != 0; ++index) {
            claim_sockets(pids[index], sockets, socket_count, claimed, rows, capacity, count);
        }
        for (uint32_t index = 0; unclaimed && index < socket_count && *count < capacity; ++index) {
            if (!claimed[index]) rows[(*count)++] = sockets[index].listener;
        }
    }
    free(sockets);
    free(claimed);
}

/* Signals the process that has `pid` and started at `start`: OB_READ once sent,
 * OB_GONE when no such process lives, or OB_REFUSED. A process descriptor names
 * one process for good, so a PID reused after the check is never signalled; a
 * kernel without them is asked again right before the signal. */
int ob_posix_table_signal(int32_t pid, uint64_t start, int signal_number) {
#if defined(SYS_pidfd_open) && defined(SYS_pidfd_send_signal)
    const int descriptor = (int)syscall(SYS_pidfd_open, pid, 0);
    if (descriptor < 0 && errno == ESRCH) return OB_GONE;
#else
    const int descriptor = -1;
#endif
    struct ob_table_process row;
    int result = ob_posix_table_process(pid, &row);
    if (result == OB_READ && row.start != start) result = OB_GONE;
    if (result == OB_READ) {
        int sent;
#if defined(SYS_pidfd_open) && defined(SYS_pidfd_send_signal)
        if (descriptor >= 0) sent = (int)syscall(SYS_pidfd_send_signal, descriptor, signal_number, NULL, 0);
        else
#endif
            sent = kill(pid, signal_number);
        if (sent != 0) result = errno == ESRCH ? OB_GONE : OB_REFUSED;
    }
    if (descriptor >= 0) (void)close(descriptor);
    return result;
}

#elif defined(__APPLE__)

int ob_posix_table_pids(int32_t *pids, uint32_t capacity, uint32_t *count) {
    _Static_assert(sizeof(pid_t) == sizeof(int32_t), "PID width");
    *count = 0;
    const int bytes = proc_listpids(PROC_ALL_PIDS, 0, pids, (int)(capacity * sizeof(int32_t)));
    if (bytes <= 0) return OB_GONE;
    const uint32_t listed = (uint32_t)bytes / (uint32_t)sizeof(int32_t);
    for (uint32_t index = 0; index < listed; ++index) {
        if (pids[index] > 0) pids[(*count)++] = pids[index];
    }
    return listed == capacity ? OB_MORE : OB_READ;
}

/* proc_pid_rusage reports processor times in Mach absolute time units, which are
 * nanoseconds on Intel processors and timebase ticks on Apple silicon. */
static uint64_t mach_microseconds(uint64_t units) {
    mach_timebase_info_data_t base = {0, 0};
    if (mach_timebase_info(&base) != KERN_SUCCESS || base.denom == 0) return 0;
    const uint64_t nanoseconds = units / base.denom * base.numer + units % base.denom * base.numer / base.denom;
    return nanoseconds / 1000u;
}

int ob_posix_table_process(int32_t pid, struct ob_table_process *row) {
    struct kinfo_proc info;
    int name[4] = {CTL_KERN, KERN_PROC, KERN_PROC_PID, pid};
    size_t size = sizeof(info);
    memset(&info, 0, sizeof(info));
    if (sysctl(name, 4, &info, &size, NULL, 0) != 0 || size != sizeof(info) ||
            info.kp_proc.p_pid != pid || info.kp_proc.p_stat == SZOMB) return OB_GONE;
    const struct timeval started = info.kp_proc.p_starttime;
    if (started.tv_sec <= 0 || started.tv_usec < 0) return OB_GONE;
    row->start = (uint64_t)started.tv_sec * 1000000u + (uint64_t)started.tv_usec;
    row->processor_us = 0;
    row->memory_bytes = 0;
    row->pid = pid;
    row->parent_pid = info.kp_eproc.e_ppid > 0 ? (int32_t)info.kp_eproc.e_ppid : 0;
    const pid_t session = getsid(pid);
    row->session = session > 0 ? (int32_t)session : 0;
    row->own = info.kp_eproc.e_ucred.cr_uid == geteuid();
    copy_name(row, info.kp_proc.p_comm, strnlen(info.kp_proc.p_comm, sizeof(info.kp_proc.p_comm)));
    struct rusage_info_v2 usage;
    memset(&usage, 0, sizeof(usage));
    if (proc_pid_rusage(pid, RUSAGE_INFO_V2, (rusage_info_t *)&usage) == 0) {
        row->processor_us = mach_microseconds(usage.ri_user_time + usage.ri_system_time);
        row->memory_bytes = usage.ri_phys_footprint;
    }
    return OB_READ;
}

/* KERN_PROCARGS2 holds argc, the exec path, NUL padding, argv, then the environment.
 * Return the first argument within `scratch`, or NULL when the process withholds them. */
static const char *argument_area(int32_t pid, char *scratch, size_t scratch_bytes, int *argc, const char **end) {
    int query[3] = {CTL_KERN, KERN_PROCARGS2, pid};
    size_t size = scratch_bytes;
    if (scratch_bytes <= sizeof(*argc) || sysctl(query, 3, scratch, &size, NULL, 0) != 0 ||
            size <= sizeof(*argc) || size > scratch_bytes) return NULL;
    memcpy(argc, scratch, sizeof(*argc));
    *end = scratch + size;
    const char *cursor = scratch + sizeof(*argc);
    while (cursor < *end && *cursor != '\0') ++cursor;
    while (cursor < *end && *cursor == '\0') ++cursor;
    return cursor;
}

/* Where the `argc` arguments that begin at `cursor` end, or NULL when they are cut. */
static const char *skip_arguments(const char *cursor, const char *end, int argc) {
    for (int index = 0; index < argc && cursor < end; ++index) {
        const char *terminator = memchr(cursor, '\0', (size_t)(end - cursor));
        if (terminator == NULL) return NULL;
        cursor = terminator + 1;
    }
    return cursor;
}

/* The kernel leaves the environment out for a program it protects. */
uint32_t ob_posix_table_variable(int32_t pid, const char *name, char *out, uint32_t capacity,
        char *scratch, size_t scratch_bytes) {
    int argc = 0;
    const char *end = NULL;
    const char *cursor = argument_area(pid, scratch, scratch_bytes, &argc, &end);
    if (cursor != NULL) cursor = skip_arguments(cursor, end, argc);
    return cursor != NULL && cursor < end ? find_variable(cursor, (size_t)(end - cursor), name, out, capacity) : 0;
}

const char *ob_posix_table_arguments(int32_t pid, char *scratch, size_t scratch_bytes, size_t *length) {
    int argc = 0;
    const char *end = NULL;
    const char *first = argument_area(pid, scratch, scratch_bytes, &argc, &end);
    const char *after = first == NULL ? NULL : skip_arguments(first, end, argc);
    if (after == NULL) return NULL;
    *length = (size_t)(after - first);
    return first;
}

size_t ob_posix_table_scratch_bytes(void) {
    int name[2] = {CTL_KERN, KERN_ARGMAX};
    int maximum = 0;
    size_t size = sizeof(maximum);
    if (sysctl(name, 2, &maximum, &size, NULL, 0) != 0 || maximum <= 0 || maximum > (16 << 20)) return 1u << 20;
    return (size_t)maximum;
}

static void add_sockets(int32_t pid, struct ob_table_listener *rows, uint32_t capacity, uint32_t *count) {
    struct proc_fdinfo descriptors[1024];
    const int bytes = proc_pidinfo(pid, PROC_PIDLISTFDS, 0, descriptors, (int)sizeof(descriptors));
    if (bytes <= 0) return;
    const uint32_t first = *count;
    for (size_t index = 0; index < (size_t)bytes / sizeof(descriptors[0]) && *count < capacity; ++index) {
        if (descriptors[index].proc_fdtype != PROX_FDTYPE_SOCKET) continue;
        struct socket_fdinfo socket;
        if (proc_pidfdinfo(pid, descriptors[index].proc_fd, PROC_PIDFDSOCKETINFO, &socket, (int)sizeof(socket)) !=
                (int)sizeof(socket) || socket.psi.soi_kind != SOCKINFO_TCP ||
                socket.psi.soi_proto.pri_tcp.tcpsi_state != TSI_S_LISTEN) continue;
        const struct in_sockinfo *local = &socket.psi.soi_proto.pri_tcp.tcpsi_ini;
        struct ob_table_listener row;
        memset(&row, 0, sizeof(row));
        row.pid = pid;
        row.port = ntohs((uint16_t)local->insi_lport);
        if (socket.psi.soi_family == AF_INET6) {
            row.family = 6;
            memcpy(row.address, &local->insi_laddr.ina_6, 16);
        } else {
            row.family = 4;
            memcpy(row.address, &local->insi_laddr.ina_46.i46a_addr4, 4);
        }
        int listed = 0;
        for (uint32_t earlier = first; earlier < *count && !listed; ++earlier) {
            listed = memcmp(&rows[earlier], &row, sizeof(row)) == 0;
        }
        if (!listed) rows[(*count)++] = row;
    }
}

/* `net.inet.tcp.pcblist_n` lists every socket of the computer, other users' too, as
 * records that begin with their length and kind; netstat reads the same list. An
 * internet record precedes its socket record. The system headers leave these two out. */
#pragma pack(push, 4)
struct internet_record {
    uint32_t length;
    uint32_t kind;
    uint64_t handle;
    uint16_t foreign_port;
    uint16_t local_port;
    uint64_t protocol_handle;
    uint64_t generation;
    int32_t flags;
    uint32_t flow;
    uint8_t version;
    uint8_t time_to_live;
    uint8_t protocol;
    uint8_t foreign_address[16];
    uint8_t local_address[16];
};
struct socket_record {
    uint32_t length;
    uint32_t kind;
    uint64_t handle;
    int16_t type;
    uint32_t options;
    int16_t linger;
    int16_t state;
    uint64_t protocol_handle;
    int32_t protocol;
    int32_t family;
    int16_t queue[4];
    uint16_t error;
    int32_t process_group;
    uint32_t out_of_band;
    uint32_t user;
    int32_t last_pid;
};
#pragma pack(pop)
enum { RECORD_SOCKET = 0x001, RECORD_INTERNET = 0x010, RECORD_IPV6 = 0x2 };

static int holds_port(const struct ob_table_listener *rows, uint32_t count, uint16_t port, uint16_t family) {
    for (uint32_t index = 0; index < count; ++index) {
        if (rows[index].port == port && rows[index].family == family) return 1;
    }
    return 0;
}

/* The listening sockets of processes this user cannot read. */
static void add_unclaimed(struct ob_table_listener *rows, uint32_t capacity, uint32_t *count) {
    size_t size = 0;
    if (sysctlbyname("net.inet.tcp.pcblist_n", NULL, &size, NULL, 0) != 0 || size == 0 || size > (64u << 20)) return;
    size += size / 4;
    unsigned char *list = malloc(size);
    if (list == NULL) return;
    if (sysctlbyname("net.inet.tcp.pcblist_n", list, &size, NULL, 0) != 0) size = 0;
    const uint32_t claimed = *count;
    struct internet_record internet;
    memset(&internet, 0, sizeof(internet));
    /* The first record is the list's own header. */
    for (size_t offset = 0; offset + 2 * sizeof(uint32_t) <= size && *count < capacity;) {
        uint32_t length = 0, kind = 0;
        memcpy(&length, list + offset, sizeof(length));
        memcpy(&kind, list + offset + sizeof(length), sizeof(kind));
        if (length < 2 * sizeof(uint32_t) || length > size - offset) break;
        if (offset != 0 && kind == RECORD_INTERNET && length >= sizeof(internet)) {
            memcpy(&internet, list + offset, sizeof(internet));
        } else if (offset != 0 && kind == RECORD_SOCKET && length >= sizeof(struct socket_record)) {
            struct socket_record socket;
            memcpy(&socket, list + offset, sizeof(socket));
            const uint16_t family = internet.version & RECORD_IPV6 ? 6 : 4;
            const uint16_t port = ntohs(internet.local_port);
            if ((socket.options & SO_ACCEPTCONN) != 0 && port != 0 && !holds_port(rows, claimed, port, family)) {
                struct ob_table_listener *row = &rows[(*count)++];
                memset(row, 0, sizeof(*row));
                row->pid = socket.last_pid > 0 ? socket.last_pid : 0;
                row->port = port;
                row->family = family;
                memcpy(row->address, internet.local_address + (family == 6 ? 0 : 12), family == 6 ? 16 : 4);
            }
        }
        offset += ((size_t)length + 7) & ~(size_t)7;
    }
    free(list);
}

void ob_posix_table_listeners(const int32_t *pids, uint32_t pid_count, int unclaimed,
        struct ob_table_listener *rows, uint32_t capacity, uint32_t *count) {
    *count = 0;
    for (uint32_t index = 0; index < pid_count; ++index) add_sockets(pids[index], rows, capacity, count);
    if (unclaimed) add_unclaimed(rows, capacity, count);
}

int ob_posix_table_signal(int32_t pid, uint64_t start, int signal_number) {
    struct ob_table_process row;
    const int result = ob_posix_table_process(pid, &row);
    if (result != OB_READ || row.start != start) return OB_GONE;
    if (kill(pid, signal_number) == 0) return OB_READ;
    return errno == ESRCH ? OB_GONE : OB_REFUSED;
}

#endif
