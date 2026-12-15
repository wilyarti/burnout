# Tier 05 (counted) — naive reference program
li t0, 1
li t1, 4
sw x0, MINE(gp)
addi t2, x0, 0
sw t0, MOVE(gp)
addi t1, t1, -1
bne t1, x0, -16
li t2, 2
sw t2, MOVE(gp)
j -32
