# -*- coding: utf-8 -*-
# 检查 TS/TSX 文件中的常见语法陷阱：
# 1. 未转义反引号奇偶不配对
# 2. 模板字符串内的裸三连反引号
# 3. 双引号字符串内嵌套 ASCII 双引号
import re
import sys
import io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

FILES = [
    'lib/engine/providers.ts',
    'lib/engine/personas.ts',
    'lib/engine/audiences.ts',
    'lib/engine/title-bank.ts',
    'lib/engine/trend-engine.ts',
    'lib/engine/generation.ts',
    'lib/engine/scoring.ts',
    'lib/engine/image-director.ts',
    'lib/engine/pipeline.ts',
    'lib/engine-actions.ts',
    'components/EngineRunForm.tsx',
    'components/EngineCandidateCard.tsx',
    'app/engine/page.tsx',
    'app/engine/[id]/page.tsx',
]

BT = chr(96)        # backtick
BS = chr(92)        # backslash
DQ = chr(34)        # double quote

unescaped_bt_re = re.compile('(?<!' + re.escape(BS) + ')' + re.escape(BT))
triple_bt_re = re.compile('(?<!' + re.escape(BS) + ')' + re.escape(BT) * 3)
dq_str_re = re.compile(DQ + '(?:[^' + DQ + re.escape(BS) + ']|' + re.escape(BS) + '.)*' + DQ)
sq_str_re = re.compile("'(?:[^'" + re.escape(BS) + "]|" + re.escape(BS) + ".)*'")

all_ok = True
for f in FILES:
    try:
        with open(f, 'r', encoding='utf-8') as fp:
            content = fp.read()
    except OSError:
        print('MISSING ' + f)
        all_ok = False
        continue

    problems = []

    n_bt = len(unescaped_bt_re.findall(content))
    if n_bt % 2 != 0:
        problems.append('ODD unescaped backticks: %d' % n_bt)

    for m in triple_bt_re.finditer(content):
        ctx_before = content[max(0, m.start() - 15):m.start()]
        ctx_after = content[m.end():m.end() + 40]
        if '/' in ctx_before[-3:] or 'exec' in ctx_after:
            continue  # regex literal
        line = content[:m.start()].count('\n') + 1
        problems.append('raw triple-backtick at line %d' % line)

    in_template = False
    for i, line in enumerate(content.split('\n'), 1):
        s = line.strip()
        if s.startswith('//') or s.startswith('*'):
            continue
        bt_in_line = len(unescaped_bt_re.findall(line))
        if bt_in_line % 2 != 0:
            in_template = not in_template
            continue
        if in_template:
            continue
        cleaned = dq_str_re.sub('%S%', line)
        cleaned = sq_str_re.sub('%s%', cleaned)
        cleaned = re.sub('//.*$', '', cleaned)
        if DQ in cleaned:
            problems.append('unbalanced quote line %d: %s' % (i, s[:80]))

    if problems:
        all_ok = False
        print('WARN ' + f)
        for p in problems[:6]:
            print('   - ' + p)
    else:
        print('OK   ' + f)

print('')
print('ALL CLEAN' if all_ok else 'NEEDS FIXES')
