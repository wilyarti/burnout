# Tier 20 (dma_motor) — naive reference program
li t0, 1
li t1, 64
add t1, t1, t0
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
