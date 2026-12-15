# Tier 17 (fan_pwm) — best reference program
li t0, 1
li t1, 80
add t1, t1, t1
sw x0, MINE(gp)
sw t0, MOVE(gp)
j -16
