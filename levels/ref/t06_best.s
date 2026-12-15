# Tier 06 (sense) — best reference program
li t0, 1
lw t1, SENSE(gp)
beq t1, x0, 4
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -16
