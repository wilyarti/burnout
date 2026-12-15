# Tier 10 (display) — naive reference program
li t0, 1
li t1, 128
slli t1, t1, 1
addi t2, x0, 0
sw t1, SPI(gp)
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -24
