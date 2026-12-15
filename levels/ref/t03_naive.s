# Tier 03 (loop) — naive reference program
li t0, 1
sw x0, MINE(gp)
addi t1, x0, 0
sw t0, MOVE(gp)
j -12
