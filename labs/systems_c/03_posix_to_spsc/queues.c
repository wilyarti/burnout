#include "queues.h"
#include <string.h>

void mqueue_init(mqueue_t *q) {
    memset(q, 0, sizeof(*q));
    pthread_mutex_init(&q->mu, NULL);
    pthread_cond_init(&q->not_empty, NULL);
    pthread_cond_init(&q->not_full, NULL);
}

void mqueue_destroy(mqueue_t *q) {
    pthread_cond_destroy(&q->not_full);
    pthread_cond_destroy(&q->not_empty);
    pthread_mutex_destroy(&q->mu);
}

void mqueue_push(mqueue_t *q, uint64_t val) {
    /* TODO:
     * 1. Lock q->mu.
     * 2. Loop `while (q->count == Q_CAP)` calling pthread_cond_wait(&q->not_full, &q->mu)
     *    (NEVER `if` — POSIX allows spurious wakeups!).
     * 3. Write val at q->buf[q->head], advance head = (head + 1) & (Q_CAP - 1), count++.
     * 4. Signal q->not_empty and unlock q->mu.
     */
    (void)q; (void)val;
}

uint64_t mqueue_pop(mqueue_t *q) {
    /* TODO: Mirror of mqueue_push using `while (q->count == 0)` and q->not_empty / q->not_full. */
    (void)q;
    return 0;
}

void spsc_init(spsc_ring_t *r) {
    atomic_init(&r->head, 0);
    atomic_init(&r->tail, 0);
}

bool spsc_push(spsc_ring_t *r, uint64_t val) {
    /* TODO:
     * 1. Load r->head with memory_order_relaxed (only producer writes head).
     * 2. Load r->tail with memory_order_acquire (sync with consumer).
     * 3. Check if (head - tail) >= Q_CAP -> return false (full).
     * 4. Store val into r->buf[head & (Q_CAP - 1)].
     * 5. Store head + 1 into r->head with memory_order_release so buf write is visible first.
     */
    (void)r; (void)val;
    return false;
}

bool spsc_pop(spsc_ring_t *r, uint64_t *out) {
    /* TODO:
     * 1. Load r->tail with memory_order_relaxed (only consumer writes tail).
     * 2. Load r->head with memory_order_acquire (sync with producer's release).
     * 3. If tail == head -> return false (empty).
     * 4. Read *out = r->buf[tail & (Q_CAP - 1)].
     * 5. Store tail + 1 into r->tail with memory_order_release.
     */
    (void)r; (void)out;
    return false;
}
