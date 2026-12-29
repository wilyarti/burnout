#include "dram_bits.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    assert(extract_field(0x1234AB57u, 4, 4) == 0x5u);
    assert(extract_field(0xDEADBEEFu, 24, 8) == 0xDEu);
    assert(extract_field(0xCAFEBABEu, 0, 32) == 0xCAFEBABEu);

    assert(splice_field(0x1234AB57u, 4, 4, 0xF0000009u) == 0x1234AB97u);
    assert(splice_field(0x00000005u, 4, 4, 0x1234567Fu) == 0x000000F5u);
    assert(splice_field(0xAAAAAAAAu, 0, 32, 0x55555555u) == 0x55555555u);

    assert(popcount32_sparse(0u) == 0u);
    assert(popcount32_sparse(0x80000000u) == 1u);
    assert(popcount32_sparse(0x80402011u) == 5u);
    assert(popcount32_sparse(0xFFFFFFFFu) == 32u);

    uint32_t sum = 0;
    assert(add_u32_checked(0xFFFFFFFEu, 1u, &sum) && sum == 0xFFFFFFFFu);
    assert(!add_u32_checked(0xFFFFFFFFu, 1u, &sum));
    assert(!add_u32_checked(0x80000000u, 0x80000000u, &sum));

    puts("PASS: 01_types_bits");
    return 0;
}
