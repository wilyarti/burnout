# Tier 12 (ringbuf) — naive reference program
li t0, 1
addi t1, t1, 1
andi t1, t1, 15
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
