# Tier 04 (bed4x4) — naive reference program
li t0, 1
li t1, 2
sw x0, MINE(gp)
addi t2, x0, 0
sw t0, MOVE(gp)
sw x0, MINE(gp)
sw t1, MOVE(gp)
j -20
