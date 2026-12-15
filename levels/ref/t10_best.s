# Tier 10 (display) — best reference program
li t0, 1
li t1, 128
slli t1, t1, 1
sw t1, SPI(gp)
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
