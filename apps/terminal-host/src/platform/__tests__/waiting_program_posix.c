#define _POSIX_C_SOURCE 200809L
#include <unistd.h>

/* A program that waits until a signal ends it. A test runs a copy and removes the
 * file, the way an Agent's updater removes the program its running process started
 * from. A system program cannot stand in: macOS kills a copy of one at launch. */
int main(void) {
    for (;;) pause();
}
