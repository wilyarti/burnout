# Tier 19 (ecc_flash) — naive reference program
li t0, 1
li t1, 1
xor t1, t1, t0
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
