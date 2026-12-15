# Tier 13 (funcs) — best reference program
li t0, 1
addi sp, sp, -4
sw ra, 0(sp)
sw x0, MINE(gp)
lw ra, 0(sp)
addi sp, sp, 4
sw t0, MOVE(gp)
j -24
