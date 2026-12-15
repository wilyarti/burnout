# Tier 07 (drill) — naive reference program
li t0, 1
lw t1, GPIO(gp)
andi t1, t1, 2
addi t2, x0, 0
bne t1, x0, -12
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -24
