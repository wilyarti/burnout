#include "../queues.h"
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
    pthread_mutex_lock(&q->mu);
    while (q->count == Q_CAP) {
        pthread_cond_wait(&q->not_full, &q->mu);
    }
    q->buf[q->head] = val;
    q->head = (q->head + 1u) & (Q_CAP - 1u);
    q->count++;
    pthread_cond_signal(&q->not_empty);
    pthread_mutex_unlock(&q->mu);
}

uint64_t mqueue_pop(mqueue_t *q) {
    pthread_mutex_lock(&q->mu);
    while (q->count == 0) {
        pthread_cond_wait(&q->not_empty, &q->mu);
    }
    uint64_t val = q->buf[q->tail];
    q->tail = (q->tail + 1u) & (Q_CAP - 1u);
    q->count--;
    pthread_cond_signal(&q->not_full);
    pthread_mutex_unlock(&q->mu);
    return val;
}

void spsc_init(spsc_ring_t *r) {
    atomic_init(&r->head, 0);
    atomic_init(&r->tail, 0);
}

bool spsc_push(spsc_ring_t *r, uint64_t val) {
    size_t head = atomic_load_explicit(&r->head, memory_order_relaxed);
    size_t tail = atomic_load_explicit(&r->tail, memory_order_acquire);
    if ((head - tail) >= Q_CAP) return false;
    r->buf[head & (Q_CAP - 1u)] = val;
    atomic_store_explicit(&r->head, head + 1u, memory_order_release);
    return true;
}

bool spsc_pop(spsc_ring_t *r, uint64_t *out) {
    size_t tail = atomic_load_explicit(&r->tail, memory_order_relaxed);
    size_t head = atomic_load_explicit(&r->head, memory_order_acquire);
    if (tail == head) return false;
    *out = r->buf[tail & (Q_CAP - 1u)];
    atomic_store_explicit(&r->tail, tail + 1u, memory_order_release);
    return true;
}
