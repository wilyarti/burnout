# Tier 06 (sense) — naive reference program
li t0, 1
lw t1, SENSE(gp)
addi t2, x0, 0
beq t1, x0, 4
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
