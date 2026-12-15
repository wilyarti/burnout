# Tier 12 (ringbuf) — best reference program
li t0, 1
addi t1, t1, 1
andi t1, t1, 15
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -16
