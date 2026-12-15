# Tier 05 (counted) — without reference program
li t0, 1
li t1, 2
sw x0, MINE(gp)
sw t0, MOVE(gp)
sw x0, MINE(gp)
sw t1, MOVE(gp)
j -16
