# Tier 08 (rowmask) — naive reference program
li t0, 1
lw t1, ROWMASK(gp)
addi t2, x0, -1
xor t1, t1, t2
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -24
