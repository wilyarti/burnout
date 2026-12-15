# Tier 17 (fan_pwm) — naive reference program
li t0, 1
li t1, 80
add t1, t1, t1
addi t2, x0, 0
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -20
