# Tier 04 (bed4x4) — best reference program
li t0, 1
li t1, 2
sw x0, MINE(gp)
sw t0, MOVE(gp)
sw x0, MINE(gp)
sw t1, MOVE(gp)
j -16
