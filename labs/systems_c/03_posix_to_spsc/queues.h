#ifndef BURNOUT_QUEUES_H
#define BURNOUT_QUEUES_H

#include <pthread.h>
#include <stdalign.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define Q_CAP 1024u /* Must be power of 2 */

/* Part A: Classic POSIX mutex + condition-variable bounded queue. */
typedef struct {
    uint64_t        buf[Q_CAP];
    size_t          head;
    size_t          tail;
    size_t          count;
    pthread_mutex_t mu;
    pthread_cond_t  not_empty;
    pthread_cond_t  not_full;
} mqueue_t;

void mqueue_init(mqueue_t *q);
void mqueue_destroy(mqueue_t *q);
void mqueue_push(mqueue_t *q, uint64_t val);
uint64_t mqueue_pop(mqueue_t *q);

/* Part B: Cache-line padded C11 lock-free SPSC ring buffer (zero mutexes). */
typedef struct {
    alignas(64) _Atomic size_t head; /* Written by producer, read by consumer */
    alignas(64) _Atomic size_t tail; /* Written by consumer, read by producer */
    alignas(64) uint64_t       buf[Q_CAP];
} spsc_ring_t;

void spsc_init(spsc_ring_t *r);
bool spsc_push(spsc_ring_t *r, uint64_t val);
bool spsc_pop(spsc_ring_t *r, uint64_t *out);

#endif
