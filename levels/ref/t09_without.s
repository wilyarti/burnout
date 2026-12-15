# Tier 09 (bed8x8) — without reference program
li t0, 1
li t1, 4
sw x0, MINE(gp)
sw t0, MOVE(gp)
addi t1, t1, -1
bne t1, x0, -12
j -20
