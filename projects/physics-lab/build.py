from pathlib import Path
import json
import re

out = Path(__file__).resolve().parent
source = out / 'source'
original = source / 'original-v22.html'
s = original.read_text(encoding='utf-8')
s = s.replace('<title>物理实验数据处理工作台</title>', '<title>物理实验数据处理工作台 v25</title>')
css = (source / 'upgrade.css').read_text(encoding='utf-8')
for name in ['tokens.css','components.css']:
    asset=source/('lens-'+name)
    css += '\n' + asset.read_text(encoding='utf-8')
css += '\n' + (source / 'navigation.css').read_text(encoding='utf-8')
css += (source/'paper.css').read_text(encoding='utf-8')
s = s.replace('</head>', '<style>\n' + css + '\n</style>\n</head>', 1)
s = s.replace('var inst = echarts.init(q.el);\n      inst.setOption(q.option);', "var inst = echarts.init(q.el, null, {renderer:'svg'});\n      inst.setOption(LabUX.chartStyle(q.option,false,false,q.el.clientWidth));")
s = re.sub(r'  \(function\(\)\{\n    var ab=document\.querySelector\(\x27\.action-bar\x27\);[\s\S]*?  \}\)\(\);', '', s)
s = s.replace('（当前为声速、弗兰克-赫兹）', '（声速、弗兰克–赫兹、密立根油滴、双臂电桥测低电阻）')
s = s.replace('每张图可单独导出 PNG（2 倍清晰度，打印粘贴用）', '每张图可选择尺寸与彩色 / 黑白配色，导出 PNG、JPG 或 SVG，全部图表可打包为 ZIP')
scripts = '\n'.join('<script>\n' + (source / name).read_text(encoding='utf-8') + '\n</script>' for name in ['xlsx.js','jszip.js','lens.js','kelvin.js','upgrade.js','navigation.js'])
s=s.replace("demoFlag = !saved;", "demoFlag = !saved && !exp.blankStart;")
s=s.replace("currentValues = defaultsFrom(currentExp); demoFlag = true;", "currentValues = currentExp.example ? currentExp.example() : defaultsFrom(currentExp); demoFlag = true;")
s=s.replace("var backup = JSON.parse(JSON.stringify(currentValues));","var previousDemo = demoFlag; var backup = JSON.parse(JSON.stringify(currentValues));")
s=s.replace("currentValues = v; demoFlag = false;", "currentValues = currentExp.blankStart ? defaultsFrom(currentExp) : v; demoFlag = false;")
s=s.replace("currentValues = backup; renderForm", "currentValues = backup; demoFlag = previousDemo; renderForm")
s=s.replace("inp.classList.remove('err');\n    demoFlag = false;", "inp.classList.remove('err');\n    if (!currentExp.blankStart) demoFlag = false;")
s=s.replace("'P = ' + settings.P + '，k = ' + settings.k + '，t修正 ' + (settings.tCorr?'开':'关')", "model.method || ('P = ' + settings.P + '，k = ' + settings.k + '，t修正 ' + (settings.tCorr?'开':'关'))")
s=s.replace("['9','实验与工具']", "[String(EXPERIMENTS.length),'实验与工具']")
s=s.replace('修改后自动重新计算','修改处理参数后请重新生成报告')
s=s.replace('id="toast-wrap"', 'id="toast-wrap" role="status" aria-live="polite"')
s=s.replace("if (!$('#report').hidden && currentExp) runCompute(false);", "if (currentExp) LabUX.invalidate();")
s=s.replace("settings = rec.settings;", "settings = JSON.parse(JSON.stringify(rec.settings));")
s=s.replace("currentValues = rec.values;", "currentValues = JSON.parse(JSON.stringify(rec.values));")
s=s.replace("  currentValues = v;\n  saveInputsSoon();", "  if (!currentExp.blankStart) currentValues = v;\n  saveInputsSoon();")
s=s.replace("values: v, settings: JSON.parse", "values: JSON.parse(JSON.stringify(currentExp.blankStart ? currentValues : v)), settings: JSON.parse")
s=s.replace("var lines = [lastModel.title, metaLine(), ''];", "var lines = [lastModel.title, metaLine()]; if (demoFlag) lines.push('示例数据，仅供演示'); lines.push('');")
s=s.replace("scrollIntoView({behavior:'smooth'})","scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})")
notices = {p.stem: p.read_text(encoding='utf-8') for p in sorted((out / 'licenses').glob('*.txt'))}
scripts += '\n<script type="application/json" id="third-party-notices">' + json.dumps(notices, ensure_ascii=False).replace('<', r'\u003c') + '</script>'
s = (scripts + '\n</body>').join(s.rsplit('</body>', 1))
(out / 'index.html').write_text(s, encoding='utf-8')
print(out / 'index.html')
