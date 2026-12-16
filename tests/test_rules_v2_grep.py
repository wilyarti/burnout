#!/usr/bin/env python3
"""Issue #86 Rules v2 static invariant grep test:
1. No upgrade field (upgrade_lvl / unlock_lvl) is read by any budget, instruction-unlock,
   hardware-power, CPU-boot, or coach-abstraction function.
2. Drone farm step/quest functions in core/refresh.c never credit bank_power.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def extract_c_function(src: str, fn_name: str) -> str:
    m = re.search(rf'\b{re.escape(fn_name)}\s*\([^;]*\)\s*\{{', src)
    if not m:
        raise AssertionError(f"Function '{fn_name}' not found")
    start = m.end() - 1
    depth = 0
    for i in range(start, len(src)):
        ch = src[i]
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return src[m.start():i + 1]
    raise AssertionError(f"Unclosed brace for function '{fn_name}'")


def strip_c_comments(code: str) -> str:
    code = re.sub(r'/\*.*?\*/', '', code, flags=re.S)
    code = re.sub(r'//.*', '', code)
    return code


def main() -> int:
    failures = []

    mem_tree_src = (ROOT / 'core' / 'mem_tree.c').read_text(encoding='utf-8')
    guarded_mt_fns = [
        'mt_get_tolerance',
        'mt_set_tolerance',
        'mt_diff_mult_x100',
        'mt_region_budget_size',
        'mt_region_budget',
        'mt_region_step_cap',
        'mt_calc_eff_x1000',
        'mt_insn_group_unlocked',
        'mt_op_unlocked',
        'mt_region_missing_insn_group',
        'mt_complete_lesson',
        'mt_pass_quiz',
        'mt_complete_chapter',
        'mt_pass_chapter_quiz',
        'mt_can_power_region',
        'mt_power_region',
        'mt_boot_cpu',
    ]
    for fn in guarded_mt_fns:
        body = strip_c_comments(extract_c_function(mem_tree_src, fn))
        if re.search(r'\b(upgrade_lvl|unlock_lvl|mt_upgrade_)\b', body):
            failures.append(f"core/mem_tree.c:{fn} reads an upgrade field!")

    # Verify mt_run_program never reads upgrade_lvl/unlock_lvl directly (only calls mt_upgrade_* when computing bounty)
    run_body = strip_c_comments(extract_c_function(mem_tree_src, 'mt_run_program'))
    if re.search(r'\b(upgrade_lvl|unlock_lvl)\b', run_body):
        failures.append("core/mem_tree.c:mt_run_program directly reads upgrade_lvl/unlock_lvl!")

    coach_src = (ROOT / 'core' / 'coach.c').read_text(encoding='utf-8')
    coach_abs = strip_c_comments(extract_c_function(coach_src, 'coach_abstract'))
    if re.search(r'\b(upgrade_lvl|unlock_lvl)\b', coach_abs):
        failures.append("core/coach.c:coach_abstract reads upgrade_lvl/unlock_lvl!")

    refresh_src = (ROOT / 'core' / 'refresh.c').read_text(encoding='utf-8')
    for fn in ['check_farm_quests', 'ref_step']:
        body = strip_c_comments(extract_c_function(refresh_src, fn))
        if re.search(r'bank_power\s*\+=', body):
            failures.append(f"core/refresh.c:{fn} still credits bank_power (violates Rule 1: 0-Byte drone farm)!")

    if failures:
        for f in failures:
            print(f"FAIL: {f}", file=sys.stderr)
        return 1

    print(f"rules_v2_grep ok: checked {len(guarded_mt_fns) + 4} functions (0 upgrade-gate or drone-income leaks)")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
