# Tier 08 (rowmask) — best reference program
li t0, 1
lw t1, ROWMASK(gp)
addi t2, x0, -1
xor t1, t1, t2
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
