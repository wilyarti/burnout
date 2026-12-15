# Tier 07 (drill) — best reference program
li t0, 1
lw t1, GPIO(gp)
andi t1, t1, 2
bne t1, x0, -8
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
