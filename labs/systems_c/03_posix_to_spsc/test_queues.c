#define _POSIX_C_SOURCE 200809L
#include "queues.h"

#include <assert.h>
#include <sched.h>
#include <stdio.h>
#include <time.h>

#define TOTAL_ITEMS 200000u

static double now_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec * 1000.0 + (double)ts.tv_nsec / 1e6;
}

static void *mq_producer(void *arg) {
    mqueue_t *q = (mqueue_t *)arg;
    for (uint64_t i = 1; i <= TOTAL_ITEMS; i++) mqueue_push(q, i);
    return NULL;
}

static void *spsc_producer(void *arg) {
    spsc_ring_t *r = (spsc_ring_t *)arg;
    for (uint64_t i = 1; i <= TOTAL_ITEMS; i++) {
        while (!spsc_push(r, i)) {
            sched_yield();
        }
    }
    return NULL;
}

int main(void) {
    /* Verify cache-line isolation between head and tail */
    assert(offsetof(spsc_ring_t, tail) - offsetof(spsc_ring_t, head) >= 64);

    /* 1. Stress-test POSIX mutex + condvar queue */
    mqueue_t mq;
    mqueue_init(&mq);
    pthread_t t1;
    double t0 = now_ms();
    assert(pthread_create(&t1, NULL, mq_producer, &mq) == 0);
    for (uint64_t i = 1; i <= TOTAL_ITEMS; i++) {
        uint64_t v = mqueue_pop(&mq);
        assert(v == i);
    }
    pthread_join(t1, NULL);
    double mq_ms = now_ms() - t0;
    mqueue_destroy(&mq);

    /* 2. Stress-test C11 lock-free SPSC ring */
    static spsc_ring_t ring;
    spsc_init(&ring);
    pthread_t t2;
    t0 = now_ms();
    assert(pthread_create(&t2, NULL, spsc_producer, &ring) == 0);
    for (uint64_t i = 1; i <= TOTAL_ITEMS; i++) {
        uint64_t v = 0;
        while (!spsc_pop(&ring, &v)) {
            sched_yield();
        }
        assert(v == i);
    }
    pthread_join(t2, NULL);
    double spsc_ms = now_ms() - t0;

    printf("03_posix_to_spsc: ALL TESTS PASSED (200k items: mutex=%.2f ms, spsc=%.2f ms)\n", mq_ms, spsc_ms);
    return 0;
}
