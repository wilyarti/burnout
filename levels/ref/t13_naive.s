# Tier 13 (funcs) — naive reference program
li t0, 1
addi sp, sp, -4
sw ra, 0(sp)
addi t2, x0, 0
sw x0, MINE(gp)
lw ra, 0(sp)
addi sp, sp, 4
sw t0, MOVE(gp)
j -28
