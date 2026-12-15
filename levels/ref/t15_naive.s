# Tier 15 (timer_irq) — naive reference program
li t0, 1
addi sp, sp, -4
sw t0, 0(sp)
addi t2, x0, 0
sw x0, MINE(gp)
lw t0, 0(sp)
addi sp, sp, 4
sw t0, MOVE(gp)
j -28
