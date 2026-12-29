#include "ptr_ops.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    uint32_t arr[5] = { 10, 20, 30, 40, 50 };
    reverse_words(&arr[0], &arr[4]);
    assert(arr[0] == 50 && arr[1] == 40 && arr[2] == 30 && arr[3] == 20 && arr[4] == 10);

    node_t n3 = { 0x3000u, NULL };
    node_t n2 = { 0x2000u, &n3 };
    node_t n1 = { 0x1000u, &n2 };
    assert(patch_linked_nodes(&n1, 0x5Au) == 3u);
    assert(n1.word == 0x105Au && n2.word == 0x205Au && n3.word == 0x305Au);
    assert(patch_linked_nodes(NULL, 0xFFu) == 0u);

    char buf[6];
    size_t w = copy_label_bounded(buf, sizeof(buf), "BURNOUT_DRAM");
    assert(w == 5u && strcmp(buf, "BURNO") == 0);
    w = copy_label_bounded(buf, sizeof(buf), "OK");
    assert(w == 2u && strcmp(buf, "OK") == 0);
    assert(copy_label_bounded(buf, 0, "ABC") == 0u);

    puts("PASS: 04_pointers_strings");
    return 0;
}
