#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Chess2B2T Club · 67-elo 管理工具

用法：
    python elo.py

直接修改 js/club.js 里的 MEMBERS 数组（并同步 index.html 的「最近结算」说明），
保存后刷新网页即可看到最新积分榜。只依赖 Python 标准库。

规则（与 Hexacontakaiheptaelo.txt / 首页制度全文一致）：
    预期胜率  E_A = 1 / (1 + 10^((R_B - R_A) / 200))
    积分变化  ΔR  = K × (S - E)，胜 1 分、和 0.5 分、负 0 分
    K 值      ≤300 → 64；301–600 → 48；601–900 → 32；901–1199 → 24；≥1200 → 16
    每场结果四舍五入取整。
"""

from __future__ import annotations

import math
import re
import sys
import unicodedata
from pathlib import Path

BASE = Path(__file__).resolve().parent
CLUB_JS = BASE / "js" / "club.js"
INDEX_HTML = BASE / "index.html"

# ---------------------------------------------------------------------------
# 67-elo 规则
# ---------------------------------------------------------------------------
ELO_SCALE = 200  # E = 1 / (1 + 10^((Rb - Ra) / 200))

TIERS = [
    (200, "炮灰"),
    (487, "士官"),
    (670, "尉官"),
    (820, "校官"),
    (1000, "将官"),
    (math.inf, "特级上将"),
]


def tier_of(rating):
    for upper, name in TIERS:
        if rating < upper:
            return name
    return TIERS[-1][1]


def k_of(rating):
    if rating <= 300:
        return 64
    if rating <= 600:
        return 48
    if rating <= 900:
        return 32
    if rating < 1200:
        return 24
    return 16


def expected_score(ra, rb):
    """A 对 B 的预期胜率。"""
    return 1.0 / (1.0 + 10.0 ** ((rb - ra) / ELO_SCALE))


def round_half_away(x):
    """四舍五入（0.5 远离 0），避免 Python round() 的银行家舍入。"""
    if x >= 0:
        return int(math.floor(x + 0.5))
    return -int(math.floor(-x + 0.5))


def elo_deltas(ra, rb, score_a):
    """返回 (E_A, E_B, ΔR_A, ΔR_B)，Δ 已取整。K 值按赛前积分取档。"""
    ea = expected_score(ra, rb)
    eb = 1.0 - ea
    sb = 1.0 - score_a
    da = round_half_away(k_of(ra) * (score_a - ea))
    db = round_half_away(k_of(rb) * (sb - eb))
    return ea, eb, da, db


# ---------------------------------------------------------------------------
# 读写 js/club.js 的 MEMBERS 数组
# ---------------------------------------------------------------------------
MEMBERS_BLOCK_RE = re.compile(r"var\s+MEMBERS\s*=\s*\[(.*?)\];", re.S)
OBJECT_RE = re.compile(r"\{([^{}]*)\}")
FIELD_RE = re.compile(r"(\w+)\s*:\s*('(?:[^'\\]|\\.)*'|null|-?\d+(?:\.\d+)?)")
NOTE_RE = re.compile(r'<p class="table-note">.*?</p>', re.S)


def js_str(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


def js_unescape(raw):
    inner = raw[1:-1]
    out = []
    i = 0
    while i < len(inner):
        ch = inner[i]
        if ch == "\\" and i + 1 < len(inner):
            out.append(inner[i + 1])
            i += 2
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def normalize_member(raw):
    rating = raw.get("rating")
    if isinstance(rating, float) and rating.is_integer():
        rating = int(rating)
    return {
        "name": str(raw.get("name", "")),
        "alias": raw.get("alias") or "",
        "rating": rating,
        "wins": int(raw.get("wins") or 0),
        "draws": int(raw.get("draws") or 0),
        "losses": int(raw.get("losses") or 0),
        "change": raw.get("change"),
    }


def load_members():
    text = CLUB_JS.read_text(encoding="utf-8")
    match = MEMBERS_BLOCK_RE.search(text)
    if not match:
        raise SystemExit("在 js/club.js 里找不到 var MEMBERS = [ ... ];，请检查文件是否被改动。")
    members = []
    for obj in OBJECT_RE.finditer(match.group(1)):
        item = {}
        for fm in FIELD_RE.finditer(obj.group(1)):
            key, raw = fm.group(1), fm.group(2)
            if raw == "null":
                val = None
            elif raw.startswith("'"):
                val = js_unescape(raw)
            elif "." in raw:
                val = float(raw)
            else:
                val = int(raw)
            item[key] = val
        members.append(normalize_member(item))
    return members


def member_to_js(m):
    parts = [f"name: {js_str(m['name'])}"]
    if m.get("alias"):
        parts.append(f"alias: {js_str(m['alias'])}")
    parts.append("rating: " + ("null" if m["rating"] is None else str(m["rating"])))
    parts.append("wins: " + str(m["wins"]))
    parts.append("draws: " + str(m["draws"]))
    parts.append("losses: " + str(m["losses"]))
    parts.append("change: " + ("null" if m["change"] is None else str(m["change"])))
    return "{ " + ", ".join(parts) + " }"


def write_text(path, text):
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    tmp.replace(path)


def save_members(members):
    text = CLUB_JS.read_text(encoding="utf-8")
    if not MEMBERS_BLOCK_RE.search(text):
        raise SystemExit("在 js/club.js 里找不到 var MEMBERS = [ ... ];，保存失败。")
    lines = ["var MEMBERS = ["]
    for i, m in enumerate(members):
        comma = "," if i < len(members) - 1 else ""
        lines.append("    " + member_to_js(m) + comma)
    lines.append("  ];")
    new_text = MEMBERS_BLOCK_RE.sub(lambda _: "\n".join(lines), text, count=1)
    write_text(CLUB_JS, new_text)


def update_note(line):
    """更新首页成员表下方的「最近结算」说明。"""
    if not INDEX_HTML.exists():
        return
    text = INDEX_HTML.read_text(encoding="utf-8")
    if not NOTE_RE.search(text):
        return
    block = (
        '<p class="table-note">\n'
        f"      {line}\n"
        "      变动列为累计变动；每场按 67-elo 公式四舍五入取整，算法见下方公式。\n"
        "    </p>"
    )
    new_text = NOTE_RE.sub(lambda _: block, text, count=1)
    write_text(INDEX_HTML, new_text)


# ---------------------------------------------------------------------------
# 显示与交互
# ---------------------------------------------------------------------------
def disp_width(s):
    return sum(2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1 for ch in str(s))


def pad(s, width, right=False):
    s = str(s)
    fill = max(0, width - disp_width(s))
    return (" " * fill + s) if right else (s + " " * fill)


def fmt_delta(v):
    if v is None:
        return "—"
    if v > 0:
        return f"+{v}"
    if v < 0:
        return f"−{abs(v)}"
    return "±0"


def fmt_change(v):
    if v is None:
        return "—"
    if v == 0:
        return "0"
    return f"+{v}" if v > 0 else f"−{abs(v)}"


def ask(prompt):
    try:
        return input(prompt).strip()
    except EOFError:
        return ""


def ask_int(prompt, allow_blank=False):
    """读一个非负整数；allow_blank 时回车返回 None。取消输入返回 'cancel'。"""
    while True:
        raw = ask(prompt)
        if raw == "":
            return None if allow_blank else "cancel"
        try:
            value = int(raw)
            if value < 0:
                raise ValueError
            return value
        except ValueError:
            print("  请输入非负整数。" + ("（回车留空）" if allow_blank else "（回车取消）"))


def print_members(members):
    if not members:
        print("  （还没有成员）")
        return
    order = sorted(
        range(len(members)),
        key=lambda i: (
            members[i]["rating"] is None,
            -(members[i]["rating"] or 0),
            members[i]["name"].lower(),
        ),
    )
    headers = ["#", "成员", "积分", "称号", "K", "对局", "胜/和/负", "变动"]
    rows = []
    for rank, idx in enumerate(order, 1):
        m = members[idx]
        has = m["rating"] is not None
        name = m["name"] + (f"  ({m['alias']})" if m["alias"] else "")
        games = m["wins"] + m["draws"] + m["losses"]
        rows.append([
            str(rank),
            name,
            str(m["rating"]) if has else "—",
            tier_of(m["rating"]) if has else "—",
            str(k_of(m["rating"])) if has else "—",
            str(games),
            f"{m['wins']}/{m['draws']}/{m['losses']}",
            fmt_change(m["change"]),
        ])
    widths = [max([disp_width(h)] + [disp_width(r[i]) for r in rows]) for i, h in enumerate(headers)]
    print("  " + "  ".join(pad(h, widths[i]) for i, h in enumerate(headers)))
    print("  " + "  ".join("─" * widths[i] for i in range(len(headers))))
    for row in rows:
        print("  " + "  ".join(pad(cell, widths[i]) for i, cell in enumerate(row)))


def pick_member(members, title):
    if not members:
        print("  还没有成员。")
        return None
    print(title)
    for i, m in enumerate(members, 1):
        rating = "待定" if m["rating"] is None else str(m["rating"])
        alias = f"  ({m['alias']})" if m["alias"] else ""
        print(f"    {i:>2}) {m['name']}{alias}  ——  {rating}")
    while True:
        raw = ask("  输入编号或名字（回车取消）: ")
        if raw == "":
            return None
        if raw.isdigit():
            num = int(raw)
            if 1 <= num <= len(members):
                return members[num - 1]
        for m in members:
            if m["name"].lower() == raw.lower():
                return m
        print("  没找到这个成员，请重新输入。")


# ---------------------------------------------------------------------------
# 各项操作
# ---------------------------------------------------------------------------
def cmd_list(members):
    print()
    print_members(members)
    print()


def cmd_add(members):
    print()
    name = ask("  成员名字（如 LHQ，回车取消）: ")
    if not name:
        print("  已取消。")
        return
    if any(m["name"].lower() == name.lower() for m in members):
        print(f"  「{name}」已经在名单里了。")
        return
    if any(ch in name for ch in "'\"\\"):
        print("  名字里不要带引号或反斜杠。")
        return

    alias = ask("  别名 / 备注（可留空）: ")
    print("  积分：直接回车 = 待定；也可以输入任意非负整数。")
    print("    初始定级：167 零基础 / 300 入门 / 670 进阶 / 999 高阶")
    print("    定级赛：  800 三战全胜 / 600 2胜1负平 / 400 1胜2负平 / 200 全负")
    rating = ask_int("  积分: ", allow_blank=True)
    if rating == "cancel":
        rating = None

    new_member = normalize_member({
        "name": name,
        "alias": alias,
        "rating": rating,
        "wins": 0,
        "draws": 0,
        "losses": 0,
        "change": 0 if rating is not None else None,
    })
    members.append(new_member)
    save_members(members)
    if rating is None:
        print(f"  已添加 {name} —— 积分待定。")
    else:
        print(f"  已添加 {name} —— 积分 {rating}（{tier_of(rating)}，K={k_of(rating)}）。")


def cmd_remove(members):
    print()
    target = pick_member(members, "选择要删除的成员：")
    if target is None:
        print("  已取消。")
        return
    confirm = ask(f"  确认删除 {target['name']}？[y/N]: ").lower()
    if confirm not in ("y", "yes"):
        print("  已取消。")
        return
    members.remove(target)
    save_members(members)
    print(f"  已删除 {target['name']}。")


def cmd_edit(members):
    print()
    target = pick_member(members, "选择要修改的成员：")
    if target is None:
        print("  已取消。")
        return
    print(f"  当前名字：{target['name']}；别名：{target['alias'] or '（无）'}")
    name = ask("  新名字（回车保持）: ")
    if name:
        if name.lower() != target["name"].lower() and any(
            m["name"].lower() == name.lower() for m in members
        ):
            print("  已经有同名成员了，未修改。")
            return
        if any(ch in name for ch in "'\"\\"):
            print("  名字里不要带引号或反斜杠。")
            return
        target["name"] = name
    alias = ask("  新别名（回车保持，输入 - 清空）: ")
    if alias == "-":
        target["alias"] = ""
    elif alias:
        if any(ch in alias for ch in "'\"\\"):
            print("  别名里不要带引号或反斜杠。")
            return
        target["alias"] = alias
    save_members(members)
    suffix = f"（{target['alias']}）" if target["alias"] else ""
    print(f"  已更新：{target['name']}{suffix}")


def cmd_set_rating(members):
    print()
    target = pick_member(members, "选择要修改积分的成员：")
    if target is None:
        print("  已取消。")
        return
    cur = target["rating"]
    cur_text = f"积分 {cur}（{tier_of(cur)}，K={k_of(cur)}）" if cur is not None else "积分待定"
    print(f"  当前：{target['name']} —— {cur_text}")
    print("  输入 +50 表示加 50，-50 表示减 50，直接输入整数表示设为该值。")
    while True:
        raw = ask("  新积分（回车取消）: ")
        if raw == "":
            print("  已取消。")
            return
        try:
            if raw[0] in "+-":
                delta = int(raw)
                if cur is None:
                    print("  当前积分待定，不能加减，请直接输入一个整数。")
                    continue
                new = cur + delta
            else:
                new = int(raw)
            if new < 0:
                raise ValueError
            break
        except ValueError:
            print("  请输入整数，例如 1200、+50 或 -50。")

    if new == cur:
        print("  积分没有变化。")
        return
    target["rating"] = new
    if cur is not None:
        target["change"] = (target["change"] or 0) + (new - cur)
    save_members(members)
    old_text = str(cur) if cur is not None else "待定"
    change_text = ""
    if cur is not None:
        change_text = f"（变动列同步为 {fmt_change(target['change'])}）"
    print(f"  已更新：{target['name']} {old_text} → {new}（{tier_of(new)}，K={k_of(new)}）{change_text}")


def cmd_record(members):
    print()
    a = pick_member(members, "选择玩家 A：")
    if a is None:
        print("  已取消。")
        return
    b = pick_member(members, "选择玩家 B：")
    if b is None:
        print("  已取消。")
        return
    if a is b:
        print("  不能和自己对局。")
        return
    if a["rating"] is None or b["rating"] is None:
        who = a["name"] if a["rating"] is None else b["name"]
        print(f"  {who} 的积分还是待定，请先用 [4] 设定积分，再录入对局。")
        return

    ra, rb = a["rating"], b["rating"]
    print()
    print(f"  对局：{a['name']}（{ra}，K={k_of(ra)}） vs {b['name']}（{rb}，K={k_of(rb)}）")
    while True:
        raw = ask(
            f"  结果：1) {a['name']} 胜    2) 和棋    3) {b['name']} 胜    （回车取消）: "
        )
        if raw == "":
            print("  已取消。")
            return
        if raw in ("1", "2", "3"):
            break
        print("  请输入 1、2 或 3。")

    score_a = {"1": 1.0, "2": 0.5, "3": 0.0}[raw]
    ea, eb, da, db = elo_deltas(ra, rb, score_a)
    na, nb = ra + da, rb + db

    print(f"  预期胜率：{a['name']} {ea * 100:.1f}%  /  {b['name']} {eb * 100:.1f}%")
    print(
        f"  积分变化：{a['name']} {fmt_delta(da)}（{ra} → {na}，{tier_of(na)}）"
        f"  /  {b['name']} {fmt_delta(db)}（{rb} → {nb}，{tier_of(nb)}）"
    )
    if ask("  确认写入？[Y/n]: ").lower() in ("n", "no"):
        print("  已取消。")
        return

    a["rating"], b["rating"] = na, nb
    a["change"] = (a["change"] or 0) + da
    b["change"] = (b["change"] or 0) + db
    if score_a == 1.0:
        a["wins"] += 1
        b["losses"] += 1
        result_text = f"{a['name']} 胜 {b['name']}"
    elif score_a == 0.5:
        a["draws"] += 1
        b["draws"] += 1
        result_text = f"{a['name']} 平 {b['name']}"
    else:
        a["losses"] += 1
        b["wins"] += 1
        result_text = f"{b['name']} 胜 {a['name']}"

    save_members(members)
    update_note(
        f"最近结算：{result_text}（{a['name']} {fmt_delta(da)} / {b['name']} {fmt_delta(db)}）。"
    )
    print(f"  已保存：{result_text}。刷新网页即可看到新积分。")


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------
MENU = [
    ("1", "查看成员与积分榜"),
    ("2", "添加成员"),
    ("3", "删除成员"),
    ("4", "修改成员积分（设定 / 增减）"),
    ("5", "录入对局结果"),
    ("6", "修改成员名字 / 别名"),
    ("0", "退出"),
]


def main():
    if not CLUB_JS.exists():
        print(f"找不到 {CLUB_JS}，请在项目目录里运行本脚本。")
        return 1
    print("=" * 52)
    print("  Chess2B2T Club · 67-elo 管理工具")
    print(f"  数据文件：{CLUB_JS.relative_to(BASE)}")
    print("=" * 52)

    while True:
        try:
            members = load_members()
        except SystemExit as exc:
            print(exc)
            return 1
        print()
        for key, label in MENU:
            print(f"  {key}) {label}")
        choice = ask("  请选择: ")
        if choice in ("0", "q", "Q", "exit"):
            print("  已退出。")
            return 0
        try:
            if choice == "1":
                cmd_list(members)
            elif choice == "2":
                cmd_add(members)
            elif choice == "3":
                cmd_remove(members)
            elif choice == "4":
                cmd_set_rating(members)
            elif choice == "5":
                cmd_record(members)
            elif choice == "6":
                cmd_edit(members)
            else:
                print("  无效选项，请输入 0–6。")
        except KeyboardInterrupt:
            print("\n  已取消。")
        except SystemExit as exc:
            print(exc)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\n  已退出。")
        sys.exit(0)