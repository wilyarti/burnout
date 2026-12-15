# Tier 11 (radio) — best reference program
li t0, 1
li t1, 90
xor t1, t1, t0
sw t1, UART(gp)
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
