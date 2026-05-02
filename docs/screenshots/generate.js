const fs = require("fs")
const path = require("path")
const sharp = require("sharp")

const outDir = path.join(__dirname, "../screenshots")

const C = {
  blue900: "#042C53",
  blue800: "#0C447C",
  blue600: "#185FA5",
  blue400: "#378ADD",
  blue200: "#85B7EB",
  blue100: "#B5D4F4",
  blue50: "#E6F1FB",
  text: "#2C2C2A",
  sub: "#5F5E5A",
  faint: "#8A98A8",
  cream: "#F1EFE8",
  panel: "#FFFFFF",
  success: "#2B7A54",
  danger: "#BA4C41",
  warning: "#A95228"
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function svg(width, height, content) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="pageBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E6F1FB"/>
      <stop offset="56%" stop-color="#F7FBFF"/>
      <stop offset="100%" stop-color="#F1EFE8"/>
    </linearGradient>
    <linearGradient id="primary" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0C447C"/>
      <stop offset="100%" stop-color="#185FA5"/>
    </linearGradient>
    <linearGradient id="softPanel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.78"/>
    </linearGradient>
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="160%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#042C53" flood-opacity="0.12"/>
    </filter>
    <filter id="smallShadow" x="-20%" y="-20%" width="140%" height="160%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#042C53" flood-opacity="0.13"/>
    </filter>
    <style>
      .ui { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
      .mono { font-family: "SFMono-Regular", Consolas, monospace; }
    </style>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#pageBg)"/>
  ${content}
</svg>`
}

function text(x, y, value, options = {}) {
  const {
    size = 16,
    weight = 400,
    fill = C.text,
    anchor = "start",
    family = "ui",
    opacity = 1,
    letterSpacing
  } = options
  const spacing = letterSpacing ? ` letter-spacing="${letterSpacing}"` : ""
  return `<text class="${family}" x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}"${spacing}>${esc(value)}</text>`
}

function rect(x, y, width, height, options = {}) {
  const {
    rx = 16,
    fill = C.panel,
    stroke = "none",
    strokeWidth = 1,
    filter,
    opacity = 1,
    dash
  } = options
  const strokeAttr = stroke === "none" ? "" : ` stroke="${stroke}" stroke-width="${strokeWidth}"`
  const filterAttr = filter ? ` filter="${filter}"` : ""
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : ""
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="${fill}" opacity="${opacity}"${strokeAttr}${filterAttr}${dashAttr}/>`
}

function line(x1, y1, x2, y2, options = {}) {
  const { stroke = C.blue100, strokeWidth = 1, dash } = options
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : ""
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${strokeWidth}"${dashAttr}/>`
}

function logo(cx, cy, size = 36, color = C.blue800) {
  const s = size / 100
  const p = (n) => (n - 50) * s
  const c = (x, y, r, stroke = C.blue400, fill = "none") =>
    `<circle cx="${cx + p(x)}" cy="${cy + p(y)}" r="${r * s}" stroke="${stroke}" stroke-width="${2.5 * s}" fill="${fill}"/>`
  const l = (x1, y1, x2, y2) =>
    `<line x1="${cx + p(x1)}" y1="${cy + p(y1)}" x2="${cx + p(x2)}" y2="${cy + p(y2)}" stroke="${color}" stroke-width="${2.8 * s}" stroke-linecap="round"/>`

  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${18 * s}" stroke="${color}" stroke-width="${3 * s}" fill="none"/>
    <circle cx="${cx}" cy="${cy}" r="${8 * s}" fill="${color}"/>
    ${l(50, 32, 50, 10)}${c(50, 6, 5)}
    ${l(64, 41, 80, 26)}${c(84, 22, 5)}
    ${l(64, 59, 80, 74)}${c(84, 78, 5)}
    ${l(50, 68, 50, 90)}${c(50, 94, 5)}
    ${l(36, 41, 20, 26)}${c(16, 22, 5)}
    ${l(36, 59, 20, 74)}${c(16, 78, 5)}
  </g>`
}

function chip(x, y, label, options = {}) {
  const {
    width = 96,
    fill = C.blue50,
    stroke = C.blue100,
    color = C.blue800,
    icon
  } = options
  return `${rect(x, y, width, 30, { rx: 15, fill, stroke })}
    ${icon ? text(x + 16, y + 20, icon, { size: 14, fill: color, anchor: "middle" }) : ""}
    ${text(x + (icon ? 30 : 16), y + 20, label, { size: 12, weight: 700, fill: color })}`
}

function field(x, y, label, value, width = 260, masked = false) {
  return `${text(x, y, label, { size: 12, weight: 700, fill: C.sub })}
    ${rect(x, y + 10, width, 42, { rx: 14, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.14)" })}
    ${text(x + 16, y + 37, masked ? "••••••••••••••••••••••••" : value, { size: 13, fill: masked ? C.faint : C.text })}`
}

function popupFrame(state) {
  const isProcessing = state === "processing"
  const isSuccess = state === "success"
  const activeMode = state === "selection" ? "选择" : "最新"
  const buttonText = state === "selection" ? "选择内容" : isProcessing ? "正在整理摘要" : "保存"
  const buttonFill = isProcessing ? "#9AA8B6" : "url(#primary)"
  const status = isSuccess
    ? { label: "已保存", tone: "success", icon: "✓" }
    : isProcessing
      ? { label: "正在整理摘要", tone: "neutral", icon: "•" }
      : null

  return `${rect(160, 36, 320, isSuccess ? 430 : isProcessing ? 430 : 390, {
    rx: 18,
    fill: "rgba(255,255,255,0.96)",
    stroke: "rgba(4,44,83,0.10)",
    filter: "url(#softShadow)"
  })}
  ${logo(194, 74, 34)}
  ${text(220, 70, "Synapse", { size: 17, weight: 800, fill: C.blue900 })}
  ${text(220, 90, "Every conversation, a new connection", { size: 10, fill: C.faint })}
  ${rect(430, 58, 34, 34, { rx: 17, fill: C.blue50, stroke: C.blue100 })}
  ${text(447, 80, "⚙", { size: 15, anchor: "middle", fill: C.blue800 })}

  ${text(176, 130, "保存范围", { size: 14, weight: 700 })}
  ${text(176, 150, activeMode === "选择" ? "点选页面上的内容块" : "只保存最近一轮", { size: 11, fill: C.faint })}
  ${chip(374, 121, "10-20 秒", { width: 90, icon: "◷" })}

  ${rect(176, 166, 288, 40, { rx: 14, fill: C.blue50, stroke: C.blue100 })}
  ${rect(activeMode === "最新" ? 180 : activeMode === "全量" ? 276 : 372, 170, 88, 32, { rx: 11, fill: "#FFFFFF", filter: "url(#smallShadow)" })}
  ${text(224, 192, "最新", { size: 13, weight: 800, anchor: "middle", fill: activeMode === "最新" ? C.blue800 : C.faint })}
  ${text(320, 192, "全量", { size: 13, weight: 700, anchor: "middle", fill: activeMode === "全量" ? C.blue800 : C.faint })}
  ${text(416, 192, "选择", { size: 13, weight: 700, anchor: "middle", fill: activeMode === "选择" ? C.blue800 : C.faint })}

  ${rect(176, 218, 288, 58, { rx: 16, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.10)" })}
  ${text(194, 242, "智能保存", { size: 14, weight: 800 })}
  ${text(194, 260, "自动命名和选择目录", { size: 11, fill: C.faint })}
  ${rect(432, 236, 18, 18, { rx: 5, fill: C.blue800 })}
  ${text(441, 250, "✓", { size: 12, weight: 800, fill: "#FFFFFF", anchor: "middle" })}

  ${rect(176, 286, 288, 58, { rx: 16, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.10)" })}
  ${text(194, 310, "保存摘要", { size: 14, weight: 800 })}
  ${text(194, 328, "写入顶部重点总结", { size: 11, fill: C.faint })}
  ${rect(432, 304, 18, 18, { rx: 5, fill: C.blue800 })}
  ${text(441, 318, "✓", { size: 12, weight: 800, fill: "#FFFFFF", anchor: "middle" })}

  ${rect(176, isSuccess ? 356 : 360, 288, 46, { rx: 18, fill: buttonFill })}
  ${text(320, isSuccess ? 385 : 389, buttonText, { size: 14, weight: 800, fill: "#FFFFFF", anchor: "middle" })}

  ${status ? `${chip(176, isSuccess ? 418 : 420, status.label, {
    width: 114,
    fill: status.tone === "success" ? "rgba(43,122,84,0.10)" : C.blue50,
    stroke: status.tone === "success" ? "rgba(43,122,84,0.20)" : C.blue100,
    color: status.tone === "success" ? C.success : C.blue800,
    icon: status.icon
  })}` : ""}
  ${isSuccess ? `${rect(350, 418, 114, 30, { rx: 15, fill: "#FFFFFF", stroke: C.blue100 })}
    ${text(407, 438, "打开文档", { size: 12, weight: 800, anchor: "middle", fill: C.blue800 })}` : ""}`
}

function popupDefault() {
  return svg(640, 430, `${popupFrame("default")}`)
}

function popupProcessing() {
  return svg(640, 500, `${popupFrame("processing")}
    ${rect(190, 442, 260, 44, { rx: 16, fill: "rgba(255,255,255,0.86)", stroke: "rgba(4,44,83,0.10)", filter: "url(#smallShadow)" })}
    ${text(210, 462, "提取", { size: 10, weight: 700, fill: C.faint })}
    ${text(276, 462, "整理", { size: 10, weight: 800, fill: C.blue900 })}
    ${text(342, 462, "写入", { size: 10, weight: 700, fill: C.faint })}
    ${text(408, 462, "完成", { size: 10, weight: 700, fill: C.faint })}
    ${line(224, 474, 416, 474, { stroke: "rgba(4,44,83,0.14)", strokeWidth: 2 })}
    ${line(224, 474, 288, 474, { stroke: C.blue800, strokeWidth: 2 })}
    ${text(320, 488, "页面浮窗同步显示保存进度", { size: 10, fill: C.faint, anchor: "middle" })}`)
}

function popupSuccess() {
  return svg(640, 510, `${popupFrame("success")}
    ${rect(190, 462, 260, 34, { rx: 17, fill: "rgba(255,255,255,0.86)", stroke: "rgba(4,44,83,0.10)" })}
    ${text(212, 483, "飞书文档已生成", { size: 12, weight: 700, fill: C.success })}
    ${text(424, 483, "3s", { size: 11, weight: 800, fill: C.faint, anchor: "middle" })}`)
}

function optionsPage() {
  return svg(2048, 1120, `
    ${rect(4, 4, 2040, 1112, { rx: 9, fill: "#F8FBFF", stroke: "rgba(4,44,83,0.18)" })}
    ${rect(4, 4, 380, 1112, { rx: 9, fill: "rgba(255,255,255,0.92)", stroke: "rgba(4,44,83,0.08)" })}
    ${line(384, 4, 384, 1116, { stroke: "rgba(4,44,83,0.14)" })}
    ${logo(65, 58, 54)}
    ${text(108, 52, "Synapse", { size: 23, weight: 900, fill: C.blue900, letterSpacing: 1 })}
    ${text(108, 76, "Control Center", { size: 17, weight: 500, fill: "#7B8A9F" })}
    ${line(27, 112, 361, 112, { stroke: "rgba(4,44,83,0.10)" })}

    ${homeNavItem(27, 140, "⌂", "主页", "品牌与配置概览", true)}
    ${homeNavItem(27, 232, "◷", "历史记录", "保存结果与过程日志")}
    ${homeNavItem(27, 322, "⚙", "大模型", "模型接口与生成参数")}
    ${homeNavItem(27, 412, "◇", "飞书配置", "应用凭据与授权")}
    ${homeNavItem(27, 502, "╘", "飞书文件夹管理", "收件箱与目标目录")}
    ${homeNavItem(27, 592, "▤", "解析兜底策略", "保存内容与状态显示")}

    ${rect(27, 903, 334, 190, { rx: 10, fill: "#EAF3FF", stroke: "rgba(12,68,124,0.16)" })}
    ${text(44, 936, "SETUP STATUS", { size: 16, weight: 800, fill: "#8A98A8", letterSpacing: 2 })}
    ${statusPill(45, 958, "应用凭据")}
    ${statusPill(45, 1002, "默认目录")}
    ${statusPill(45, 1045, "账号授权")}

    ${darkHomeHero(433, 46, 1562, 569)}

    ${homePillarCard(433, 643, "01", "收集", "CAPTURE", "从 AI 对话页捕捉有价值的问答、推理过程和", "网页正文。")}
    ${homePillarCard(960, 643, "02", "连接", "CONNECT", "用模型生成标题、摘要和路由判断，连接到合", "适的飞书目录。")}
    ${homePillarCard(1486, 643, "03", "沉淀", "COMPOUND", "把一次次对话变成可检索、可复用、持续增长", "的知识资产。")}

    ${rect(433, 871, 1562, 236, { rx: 10, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.12)", filter: "url(#smallShadow)" })}
    ${text(462, 916, "CURRENT SNAPSHOT", { size: 17, weight: 800, fill: "#8A98A8", letterSpacing: 1.6 })}
    ${text(462, 962, "当前配置概览", { size: 29, weight: 900, fill: C.text })}
    ${snapshotMetric(462, 992, "⚙", "模型", "deepseek-v4-pro", 264)}
    ${snapshotMetric(744, 992, "◇", "飞书授权", "已连接", 202)}
    ${snapshotMetric(962, 992, "╘", "目标目录", "0 个", 202)}
    ${snapshotMetric(1182, 992, "▤", "摘要保存", "已关闭", 202)}
    ${snapshotMetric(1402, 992, "◷", "历史记录", "13 条", 202)}
    ${line(462, 1098, 1966, 1098, { stroke: "rgba(4,44,83,0.10)" })}
  `)
}

function homeNavItem(x, y, icon, title, desc, active = false) {
  const fill = active ? C.blue800 : "transparent"
  const titleFill = active ? "#FFFFFF" : "#555553"
  const descFill = active ? "#B7D5F4" : "#8897A8"
  const iconFill = active ? "#FFFFFF" : "#666A6D"
  return `${rect(x, y, 335, 82, { rx: 9, fill, stroke: active ? C.blue800 : "none", filter: active ? "url(#smallShadow)" : undefined })}
    ${text(x + 28, y + 51, icon, { size: 24, weight: 800, fill: iconFill, anchor: "middle" })}
    ${text(x + 58, y + 38, title, { size: 21, weight: 900, fill: titleFill })}
    ${text(x + 58, y + 64, desc, { size: 16, weight: 600, fill: descFill })}`
}

function statusPill(x, y, label) {
  return `${rect(x, y, 299, 32, { rx: 16, fill: "rgba(70,132,137,0.14)", stroke: "none" })}
    ${text(x + 24, y + 22, "✓", { size: 16, weight: 900, fill: "#2F806A", anchor: "middle" })}
    ${text(x + 44, y + 22, label, { size: 16, weight: 900, fill: "#2F806A" })}`
}

function darkHomeHero(x, y, width, height) {
  return `<g>
    ${rect(x, y, width, height, { rx: 9, fill: "#0B4577", stroke: "none" })}
    <linearGradient id="darkHero" x1="${x}" y1="${y}" x2="${x + width}" y2="${y + height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#062F59"/>
      <stop offset="54%" stop-color="#0D4B82"/>
      <stop offset="100%" stop-color="#1B65A5"/>
    </linearGradient>
    ${rect(x, y, width, height, { rx: 9, fill: "url(#darkHero)", stroke: "none" })}
    ${heroGrid(x, y, width, height)}
    ${rect(x + 55, y + 78, 322, 36, { rx: 18, fill: "rgba(255,255,255,0.14)", stroke: "rgba(255,255,255,0.22)" })}
    ${text(x + 72, y + 102, "AI NATIVE KNOWLEDGE MEMORY", { size: 16, weight: 800, fill: "#C4D7EB", letterSpacing: 2 })}
    ${text(x + 55, y + 230, "Synapse", { size: 98, weight: 900, fill: "#FFFFFF" })}
    ${text(x + 55, y + 341, "每一次对话，都是思维的突触", { size: 31, weight: 900, fill: "#E7F2FF" })}
    ${text(x + 55, y + 402, "Synapse 是你与 AI 之间的记忆桥梁——捕捉每一次有价值的对话，将它们编织", { size: 23, weight: 700, fill: "#DAEBFF" })}
    ${text(x + 55, y + 434, "成属于你自己的知识神经网络。", { size: 23, weight: 700, fill: "#DAEBFF" })}
    ${rect(x + 55, y + 480, 210, 56, { rx: 9, fill: "#FFFFFF", stroke: "none" })}
    ${text(x + 82, y + 516, "开始配置飞书", { size: 19, weight: 900, fill: C.blue900 })}
    ${text(x + 232, y + 516, "›", { size: 30, weight: 900, fill: C.blue900, anchor: "middle" })}
    ${rect(x + 286, y + 480, 140, 56, { rx: 9, fill: "rgba(255,255,255,0.10)", stroke: "rgba(255,255,255,0.30)" })}
    ${text(x + 356, y + 516, "配置大模型", { size: 19, weight: 900, fill: "#FFFFFF", anchor: "middle" })}
    ${heroOrbit(x + 1162, y + 286)}
  </g>`
}

function heroGrid(x, y, width, height) {
  let lines = ""
  for (let gx = x + 58; gx < x + width; gx += 114) {
    lines += line(gx, y, gx, y + height, { stroke: "rgba(255,255,255,0.055)" })
  }
  for (let gy = y + 56; gy < y + height; gy += 57) {
    lines += line(x, gy, x + width, gy, { stroke: "rgba(255,255,255,0.055)" })
  }
  return lines
}

function heroOrbit(cx, cy) {
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="194" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="142" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="108" fill="rgba(255,255,255,0.13)" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
    ${rect(cx - 50, cy - 177, 100, 36, { rx: 18, fill: "rgba(255,255,255,0.16)", stroke: "rgba(255,255,255,0.24)" })}
    ${text(cx, cy - 153, "Capture", { size: 16, weight: 900, fill: "#FFFFFF", anchor: "middle" })}
    ${rect(cx + 204, cy - 18, 100, 36, { rx: 18, fill: "rgba(255,255,255,0.16)", stroke: "rgba(255,255,255,0.24)" })}
    ${text(cx + 254, cy + 6, "Connect", { size: 16, weight: 900, fill: "#FFFFFF", anchor: "middle" })}
    ${rect(cx - 60, cy + 146, 120, 36, { rx: 18, fill: "rgba(255,255,255,0.16)", stroke: "rgba(255,255,255,0.24)" })}
    ${text(cx, cy + 170, "Compound", { size: 16, weight: 900, fill: "#FFFFFF", anchor: "middle" })}
    ${heroMark(cx, cy)}
  </g>`
}

function heroMark(cx, cy) {
  const l = (x1, y1, x2, y2) =>
    line(cx + x1, cy + y1, cx + x2, cy + y2, { stroke: "#FFFFFF", strokeWidth: 6 })
  const n = (x, y) =>
    `<circle cx="${cx + x}" cy="${cy + y}" r="9" fill="#2F7FCE" stroke="#73B8FF" stroke-width="4"/>`
  return `<g>
    ${l(0, -28, 0, -72)}${n(0, -72)}
    ${l(28, -18, 58, -48)}${n(58, -48)}
    ${l(28, 18, 58, 48)}${n(58, 48)}
    ${l(0, 28, 0, 72)}${n(0, 72)}
    ${l(-28, -18, -58, -48)}${n(-58, -48)}
    ${l(-28, 18, -58, 48)}${n(-58, 48)}
    <circle cx="${cx}" cy="${cy}" r="30" fill="none" stroke="#FFFFFF" stroke-width="7"/>
    <circle cx="${cx}" cy="${cy}" r="15" fill="#E6F1FB"/>
  </g>`
}

function homePillarCard(x, y, index, title, subtitle, lineOne, lineTwo) {
  return `${rect(x, y, 510, 200, { rx: 9, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.12)", filter: "url(#smallShadow)" })}
    ${text(x + 30, y + 66, index, { size: 33, weight: 900, fill: C.blue100 })}
    ${text(x + 92, y + 59, title, { size: 29, weight: 900, fill: C.blue900 })}
    ${text(x + 92, y + 86, subtitle, { size: 15, weight: 900, fill: "#8A98A8", letterSpacing: 1.5 })}
    ${text(x + 92, y + 129, lineOne, { size: 19, weight: 600, fill: C.sub })}
    ${text(x + 92, y + 160, lineTwo, { size: 19, weight: 600, fill: C.sub })}`
}

function snapshotMetric(x, y, icon, label, value, width) {
  return `${rect(x, y, width, 84, { rx: 9, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.12)" })}
    ${rect(x + 20, y + 21, 42, 42, { rx: 10, fill: C.blue50, stroke: "none" })}
    ${text(x + 41, y + 50, icon, { size: 20, weight: 900, fill: C.blue800, anchor: "middle" })}
    ${text(x + 82, y + 34, label, { size: 15, weight: 800, fill: "#8A98A8" })}
    ${text(x + 82, y + 60, value, { size: 20, weight: 900, fill: C.text })}`
}

function navItem(x, y, icon, title, desc, active = false) {
  return `${rect(x, y, 230, 58, { rx: 18, fill: active ? C.blue50 : "transparent", stroke: active ? C.blue100 : "none" })}
    ${rect(x + 14, y + 13, 32, 32, { rx: 12, fill: active ? "#FFFFFF" : "rgba(4,44,83,0.06)" })}
    ${text(x + 30, y + 35, icon, { size: 12, weight: 800, fill: active ? C.blue800 : C.faint, anchor: "middle" })}
    ${text(x + 58, y + 25, title, { size: 14, weight: 900, fill: active ? C.blue900 : C.text })}
    ${text(x + 58, y + 44, desc, { size: 11, fill: C.faint })}`
}

function summaryCard(x, y, index, title, subtitle, detail) {
  return `${rect(x, y, 320, 150, { rx: 24, fill: "rgba(255,255,255,0.86)", stroke: "rgba(4,44,83,0.10)", filter: "url(#smallShadow)" })}
    ${text(x + 30, y + 42, index, { size: 20, weight: 900, fill: C.blue200 })}
    ${text(x + 30, y + 78, title, { size: 24, weight: 900, fill: C.blue900 })}
    ${text(x + 96, y + 78, subtitle, { size: 13, weight: 800, fill: C.blue400 })}
    ${text(x + 30, y + 112, detail, { size: 13, fill: C.sub })}`
}

function metric(x, y, label, value) {
  return `${rect(x, y, 188, 48, { rx: 18, fill: C.blue50, stroke: C.blue100 })}
    ${text(x + 18, y + 20, label, { size: 11, weight: 800, fill: C.faint })}
    ${text(x + 18, y + 38, value, { size: 14, weight: 900, fill: C.text })}`
}

function quickAction(x, y, title, desc) {
  return `${rect(x, y, 226, 56, { rx: 18, fill: C.blue50, stroke: C.blue100 })}
    ${text(x + 18, y + 24, title, { size: 13, weight: 900, fill: C.text })}
    ${text(x + 18, y + 43, desc, { size: 11, fill: C.sub })}`
}

function selectionMode() {
  return svg(1280, 760, `
    ${rect(80, 54, 1120, 610, { rx: 22, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.08)", filter: "url(#softShadow)" })}
    ${text(120, 98, "ChatGPT", { size: 18, weight: 900, fill: C.text })}
    ${chip(1016, 76, "选择模式", { width: 112, fill: C.blue50, stroke: C.blue100, color: C.blue800, icon: "✓" })}
    ${line(120, 122, 1160, 122, { stroke: "rgba(4,44,83,0.10)" })}

    ${rect(160, 158, 820, 96, { rx: 20, fill: "#F8FAFC", stroke: "rgba(4,44,83,0.08)" })}
    ${roleIcon(202, 186, "user")}
    ${text(220, 194, "用户", { size: 20, weight: 900 })}
    ${text(190, 228, "帮我整理这段课程讨论里关于智能金融技术的参考答案", { size: 17, weight: 700, fill: C.text })}

    ${rect(160, 292, 860, 238, { rx: 22, fill: C.blue50, stroke: C.blue400, strokeWidth: 3 })}
    ${roleIcon(204, 324, "bot")}
    ${text(222, 334, "回答", { size: 22, weight: 900 })}
    ${text(190, 374, "这张投影是在做课堂讨论，主题是“大模型时代下的智能金融技术”。", { size: 17, weight: 800 })}
    ${text(190, 414, "我给你按每个问题分别整理一些参考答案，你可以直接用来发言或写作。", { size: 17, weight: 800 })}
    ${text(214, 462, "1. 哪些金融科技技术不受 AI 的影响？", { size: 18, weight: 900 })}
    ${text(214, 500, "核心思路：不是完全不受影响，而是底层基础设施、合规规则和安全体系变化较慢。", { size: 15, fill: C.sub })}
    ${rect(1038, 292, 86, 34, { rx: 17, fill: "#FFFFFF", stroke: C.blue100 })}
    ${text(1081, 314, "已选中", { size: 12, weight: 900, fill: C.blue800, anchor: "middle" })}

    ${rect(260, 600, 760, 74, { rx: 22, fill: "rgba(255,255,255,0.96)", stroke: "rgba(4,44,83,0.12)", filter: "url(#smallShadow)" })}
    ${text(292, 632, "选择要保存的内容", { size: 16, weight: 900, fill: C.blue900 })}
    ${text(292, 654, "移动鼠标高亮整条对话，点击可多选，Esc 取消", { size: 13, fill: C.sub })}
    ${rect(790, 620, 88, 34, { rx: 15, fill: "#FFFFFF", stroke: C.blue100 })}
    ${text(834, 642, "取消", { size: 13, weight: 800, fill: C.blue800, anchor: "middle" })}
    ${rect(892, 620, 96, 34, { rx: 15, fill: "url(#primary)" })}
    ${text(940, 642, "保存选中", { size: 13, weight: 900, fill: "#FFFFFF", anchor: "middle" })}
  `)
}

function feishuDocument() {
  return svg(1280, 820, `
    ${rect(122, 42, 1036, 730, { rx: 14, fill: "#FFFFFF", stroke: "rgba(4,44,83,0.10)", filter: "url(#softShadow)" })}
    ${text(176, 100, "来源 URL：", { size: 18, weight: 900, fill: C.text })}
    ${text(282, 100, "https://chatgpt.com/c/example", { size: 18, fill: "#356DFF" })}
    ${line(176, 132, 1104, 132, { stroke: "rgba(4,44,83,0.12)" })}

    ${rect(176, 166, 928, 118, { rx: 16, fill: "#FFF1F1", stroke: "#FFB3B3" })}
    ${targetIcon(222, 199)}
    ${text(248, 206, "重点总结", { size: 20, weight: 900, fill: C.danger })}
    ${text(236, 246, "按问题拆解智能金融技术影响，重点区分底层基础设施、合规约束和 AI 可增强环节。", { size: 17, weight: 800, fill: C.danger })}

    ${roleIcon(198, 340, "user", 28)}
    ${text(224, 352, "用户", { size: 34, weight: 900, fill: C.text })}
    ${rect(176, 388, 928, 78, { rx: 14, fill: "#EEF4FF", stroke: "#B8CCFF" })}
    ${text(214, 437, "给我一些参考答案", { size: 22, weight: 900, fill: C.text })}

    ${roleIcon(198, 526, "bot", 28)}
    ${text(224, 538, "回答", { size: 34, weight: 900, fill: C.text })}
    ${text(176, 594, "这张投影是在做课堂讨论，主题是“大模型时代下的智能金融技术”。", { size: 20, weight: 800, fill: C.text })}
    ${text(176, 636, "我给你按每个问题分别整理一些参考答案，你可以直接用来发言或写作。", { size: 20, weight: 800, fill: C.text })}
    ${text(204, 704, "1. 哪些金融科技技术不受 AI 的影响？", { size: 21, weight: 900, fill: C.text })}
  `)
}

function roleIcon(cx, cy, type, size = 18) {
  const fill = type === "user" ? "#FFE7B8" : "#D8F0FF"
  const stroke = type === "user" ? "#B87811" : C.blue600
  const glyph = type === "user" ? "?" : "AI"
  const glyphSize = type === "user" ? size * 0.9 : size * 0.46

  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${size * 0.58}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
    ${text(cx, cy + glyphSize * 0.34, glyph, {
      size: glyphSize,
      weight: 900,
      fill: stroke,
      anchor: "middle"
    })}
  </g>`
}

function targetIcon(cx, cy) {
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="12" fill="#FFE2E2" stroke="${C.danger}" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy}" r="5" fill="${C.danger}"/>
    <line x1="${cx}" y1="${cy - 17}" x2="${cx}" y2="${cy - 9}" stroke="${C.danger}" stroke-width="2" stroke-linecap="round"/>
    <line x1="${cx + 12}" y1="${cy - 12}" x2="${cx + 18}" y2="${cy - 18}" stroke="${C.danger}" stroke-width="2" stroke-linecap="round"/>
  </g>`
}

async function render(name, imageSvg) {
  const pngPath = path.join(outDir, `${name}.png`)
  const htmlPath = path.join(outDir, `${name}.html`)
  await sharp(Buffer.from(imageSvg)).png().toFile(pngPath)
  fs.writeFileSync(
    htmlPath,
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${name}</title><style>body{margin:0;background:#f5f7fb;display:grid;place-items:center;min-height:100vh}svg{max-width:100%;height:auto}</style></head><body>${imageSvg}</body></html>`
  )
  console.log(`${name}: ${pngPath}`)
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  await render("popup-default", popupDefault())
  await render("popup-processing", popupProcessing())
  await render("popup-success", popupSuccess())
  await render("options-page", optionsPage())
  await render("selection-mode", selectionMode())
  await render("feishu-document", feishuDocument())
  console.log("All screenshots generated")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
