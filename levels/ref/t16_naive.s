# Tier 16 (dual_atomic) — naive reference program
li t0, 1
addi t1, t1, 1
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -16
