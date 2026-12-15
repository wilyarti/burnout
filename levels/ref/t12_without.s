# Tier 12 (ringbuf) — without reference program
li t0, 1
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -8
