# Tier 18 (simd) — naive reference program
li t0, 1
li t1, 15
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -16
