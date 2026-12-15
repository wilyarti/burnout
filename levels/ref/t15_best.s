# Tier 15 (timer_irq) — best reference program
li t0, 1
addi sp, sp, -4
sw t0, 0(sp)
sw x0, MINE(gp)
lw t0, 0(sp)
addi sp, sp, 4
sw t0, MOVE(gp)
j -24
