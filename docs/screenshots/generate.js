const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '../screenshots');

// ---- Popup Default ----
const popupDefault = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='340'>
  <defs>
    <filter id='shadow' x='-10%' y='-10%' width='130%' height='130%'>
      <feDropShadow dx='0' dy='4' stdDeviation='8' flood-color='#000' flood-opacity='0.12'/>
    </filter>
  </defs>
  <rect width='640' height='340' fill='#f3f4f6'/>
  <rect x='160' y='20' width='320' height='300' fill='#fff' rx='12' filter='url(#shadow)'/>
  <text x='180' y='60' font-family='Arial,sans-serif' font-size='20' font-weight='700' fill='#111827'>AI Clipper</text>
  <text x='435' y='58' font-family='Arial,sans-serif' font-size='13' fill='#9ca3af'>Settings</text>
  <rect x='176' y='80' width='145' height='34' fill='#eff6ff' stroke='#93c5fd' rx='6'/>
  <text x='205' y='102' font-family='Arial,sans-serif' font-size='14' fill='#1d4ed8'>Full Save</text>
  <rect x='329' y='80' width='145' height='34' fill='#fff' stroke='#e5e7eb' rx='6'/>
  <text x='352' y='102' font-family='Arial,sans-serif' font-size='14' fill='#6b7280'>Latest Only</text>
  <rect x='176' y='130' width='288' height='42' fill='#2563eb' rx='8'/>
  <text x='260' y='157' font-family='Arial,sans-serif' font-size='14' font-weight='500' fill='#fff'>Save to Feishu</text>
</svg>`;

// ---- Popup Processing ----
const popupProc = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='400'>
  <defs>
    <filter id='shadow' x='-10%' y='-10%' width='130%' height='130%'>
      <feDropShadow dx='0' dy='4' stdDeviation='8' flood-color='#000' flood-opacity='0.12'/>
    </filter>
  </defs>
  <rect width='640' height='400' fill='#f3f4f6'/>
  <rect x='160' y='20' width='320' height='360' fill='#fff' rx='12' filter='url(#shadow)'/>
  <text x='180' y='60' font-family='Arial,sans-serif' font-size='20' font-weight='700' fill='#111827'>AI Clipper</text>
  <text x='435' y='58' font-family='Arial,sans-serif' font-size='13' fill='#9ca3af'>Settings</text>
  <rect x='176' y='80' width='145' height='34' fill='#eff6ff' stroke='#93c5fd' rx='6'/>
  <text x='205' y='102' font-family='Arial,sans-serif' font-size='14' fill='#1d4ed8'>Full Save</text>
  <rect x='329' y='80' width='145' height='34' fill='#fff' stroke='#e5e7eb' rx='6'/>
  <text x='352' y='102' font-family='Arial,sans-serif' font-size='14' fill='#6b7280'>Latest Only</text>
  <rect x='176' y='130' width='288' height='42' fill='#9ca3af' rx='8'/>
  <text x='280' y='157' font-family='Arial,sans-serif' font-size='14' fill='#fff'>Processing...</text>
  <rect x='176' y='185' width='288' height='40' fill='#eff6ff' rx='6'/>
  <text x='195' y='210' font-family='Arial,sans-serif' font-size='14' fill='#1d4ed8'>AI Processing...</text>
</svg>`;

// ---- Popup Success ----
const popupSuccess = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='430'>
  <defs>
    <filter id='shadow' x='-10%' y='-10%' width='130%' height='130%'>
      <feDropShadow dx='0' dy='4' stdDeviation='8' flood-color='#000' flood-opacity='0.12'/>
    </filter>
  </defs>
  <rect width='640' height='430' fill='#f3f4f6'/>
  <rect x='160' y='20' width='320' height='390' fill='#fff' rx='12' filter='url(#shadow)'/>
  <text x='180' y='60' font-family='Arial,sans-serif' font-size='20' font-weight='700' fill='#111827'>AI Clipper</text>
  <text x='435' y='58' font-family='Arial,sans-serif' font-size='13' fill='#9ca3af'>Settings</text>
  <rect x='176' y='80' width='145' height='34' fill='#eff6ff' stroke='#93c5fd' rx='6'/>
  <text x='205' y='102' font-family='Arial,sans-serif' font-size='14' fill='#1d4ed8'>Full Save</text>
  <rect x='329' y='80' width='145' height='34' fill='#fff' stroke='#e5e7eb' rx='6'/>
  <text x='352' y='102' font-family='Arial,sans-serif' font-size='14' fill='#6b7280'>Latest Only</text>
  <rect x='176' y='130' width='288' height='42' fill='#2563eb' rx='8'/>
  <text x='260' y='157' font-family='Arial,sans-serif' font-size='14' font-weight='500' fill='#fff'>Save to Feishu</text>
  <rect x='176' y='185' width='288' height='56' fill='#f0fdf4' rx='6'/>
  <text x='195' y='210' font-family='Arial,sans-serif' font-size='14' fill='#15803d'>Saved Successfully</text>
  <text x='195' y='230' font-family='Arial,sans-serif' font-size='13' fill='#2563eb'>Open Document</text>
  <line x1='195' y1='232' x2='295' y2='232' stroke='#2563eb' stroke-width='1'/>
</svg>`;

// ---- Options Page ----
const optionsPage = `<svg xmlns='http://www.w3.org/2000/svg' width='1440' height='1120'>
  <defs>
    <linearGradient id='bg' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0%' stop-color='#f7f1e8'/>
      <stop offset='56%' stop-color='#f3ece2'/>
      <stop offset='100%' stop-color='#efe6dc'/>
    </linearGradient>
    <linearGradient id='panel' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0%' stop-color='rgba(255,248,241,0.96)'/>
      <stop offset='100%' stop-color='rgba(255,248,241,0.88)'/>
    </linearGradient>
    <linearGradient id='soft' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0%' stop-color='rgba(255,255,255,0.72)'/>
      <stop offset='100%' stop-color='rgba(255,255,255,0.46)'/>
    </linearGradient>
    <linearGradient id='accent' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0%' stop-color='#c96b3b'/>
      <stop offset='100%' stop-color='#a95228'/>
    </linearGradient>
    <filter id='shadow' x='-10%' y='-10%' width='130%' height='130%'>
      <feDropShadow dx='0' dy='18' stdDeviation='24' flood-color='#3e2918' flood-opacity='0.12'/>
    </filter>
  </defs>

  <rect width='1440' height='1120' fill='url(#bg)'/>
  <circle cx='120' cy='80' r='220' fill='rgba(201,107,59,0.12)'/>
  <circle cx='1320' cy='120' r='200' fill='rgba(84,115,173,0.08)'/>

  <rect x='60' y='40' width='1320' height='260' rx='32' fill='url(#panel)' stroke='rgba(79,54,33,0.12)' filter='url(#shadow)'/>
  <text x='100' y='96' font-family='Arial,sans-serif' font-size='12' letter-spacing='4' font-weight='700' fill='#9b8b7c'>EXTENSION CONTROL CENTER</text>
  <text x='100' y='168' font-family='Arial,sans-serif' font-size='56' font-weight='700' fill='#1f1a17'>让剪藏配置像工作台一样清晰、可靠、可维护。</text>
  <text x='100' y='218' font-family='Arial,sans-serif' font-size='18' fill='#6c5c4e'>统一管理大模型、飞书连接、目标知识库和解析策略，按“先连接、再落库、再优化行为”的顺序组织。</text>

  <rect x='100' y='244' width='178' height='56' rx='28' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='126' y='266' font-family='Arial,sans-serif' font-size='11' letter-spacing='2' fill='#9b8b7c'>LLM</text>
  <text x='126' y='286' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>deepseek-chat</text>
  <rect x='292' y='244' width='178' height='56' rx='28' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='318' y='266' font-family='Arial,sans-serif' font-size='11' letter-spacing='2' fill='#9b8b7c'>目标文件夹</text>
  <text x='318' y='286' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>3 个</text>
  <rect x='484' y='244' width='178' height='56' rx='28' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='510' y='266' font-family='Arial,sans-serif' font-size='11' letter-spacing='2' fill='#9b8b7c'>默认收件箱</text>
  <text x='510' y='286' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>已配置</text>

  <rect x='980' y='78' width='340' height='184' rx='28' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='1014' y='112' font-family='Arial,sans-serif' font-size='12' letter-spacing='4' font-weight='700' fill='#9b8b7c'>QUICK GUIDE</text>
  <text x='1014' y='144' font-family='Arial,sans-serif' font-size='22' font-weight='700' fill='#1f1a17'>先完成连接，再做路由与兜底。</text>
  <rect x='1192' y='100' width='96' height='28' rx='14' fill='rgba(201,107,59,0.1)'/>
  <text x='1212' y='118' font-family='Arial,sans-serif' font-size='12' font-weight='700' fill='#9c4a22'>BYOK READY</text>
  <text x='1014' y='180' font-family='Arial,sans-serif' font-size='14' fill='#1f1a17'>1. 连接模型</text>
  <text x='1014' y='200' font-family='Arial,sans-serif' font-size='13' fill='#6c5c4e'>填入 OpenAI Compatible 接口、密钥和模型名称。</text>
  <text x='1014' y='230' font-family='Arial,sans-serif' font-size='14' fill='#1f1a17'>2. 连接飞书</text>
  <text x='1014' y='250' font-family='Arial,sans-serif' font-size='13' fill='#6c5c4e'>配置 App ID、App Secret 和默认收件箱 Token。</text>
  <rect x='1014' y='272' width='130' height='40' rx='18' fill='url(#accent)'/>
  <text x='1040' y='297' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#fff8f4'>保存全部配置</text>

  <rect x='60' y='332' width='720' height='620' rx='28' fill='url(#panel)' stroke='rgba(79,54,33,0.12)' filter='url(#shadow)'/>
  <text x='130' y='394' font-family='Arial,sans-serif' font-size='12' letter-spacing='4' font-weight='700' fill='#9b8b7c'>MODEL SETUP</text>
  <text x='130' y='438' font-family='Arial,sans-serif' font-size='42' font-weight='700' fill='#1f1a17'>大模型配置</text>
  <text x='130' y='472' font-family='Arial,sans-serif' font-size='16' fill='#6c5c4e'>为内容理解与摘要生成提供稳定的模型入口。</text>

  <rect x='100' y='504' width='640' height='292' rx='24' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <rect x='130' y='530' width='150' height='28' rx='14' fill='rgba(201,107,59,0.1)'/>
  <text x='148' y='548' font-family='Arial,sans-serif' font-size='12' font-weight='700' fill='#9c4a22'>INFERENCE PIPELINE</text>
  <text x='380' y='548' font-family='Arial,sans-serif' font-size='13' fill='#6c5c4e'>建议先用低温度稳定输出，再逐步调整风格与创造性。</text>

  <text x='130' y='592' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#6c5c4e'>Provider</text>
  <rect x='130' y='604' width='286' height='46' rx='18' fill='rgba(255,255,255,0.66)' stroke='rgba(110,84,64,0.14)'/>
  <text x='152' y='633' font-family='Arial,sans-serif' font-size='14' fill='#1f1a17'>OpenAI Compatible</text>
  <text x='386' y='633' font-family='Arial,sans-serif' font-size='14' fill='#9b8b7c'>⌄</text>

  <text x='442' y='592' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#6c5c4e'>Model</text>
  <rect x='442' y='604' width='268' height='46' rx='18' fill='rgba(255,255,255,0.66)' stroke='rgba(110,84,64,0.14)'/>
  <text x='464' y='633' font-family='Arial,sans-serif' font-size='14' fill='#1f1a17'>deepseek-chat</text>

  <text x='130' y='686' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#6c5c4e'>API Key</text>
  <rect x='130' y='698' width='580' height='46' rx='18' fill='rgba(255,255,255,0.66)' stroke='rgba(110,84,64,0.14)'/>
  <text x='152' y='727' font-family='Arial,sans-serif' font-size='14' fill='#1f1a17'>••••••••••••••••••••••••••••••••</text>

  <text x='130' y='778' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#6c5c4e'>Base URL</text>
  <rect x='130' y='790' width='580' height='46' rx='18' fill='rgba(255,255,255,0.66)' stroke='rgba(110,84,64,0.14)'/>
  <text x='152' y='819' font-family='Arial,sans-serif' font-size='14' fill='#1f1a17'>https://api.deepseek.com/v1</text>

  <rect x='100' y='824' width='640' height='98' rx='24' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='130' y='858' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#6c5c4e'>Temperature</text>
  <rect x='640' y='840' width='46' height='24' rx='12' fill='rgba(84,115,173,0.1)'/>
  <text x='654' y='857' font-family='Arial,sans-serif' font-size='12' font-weight='700' fill='#3a5684'>0.1</text>
  <rect x='130' y='882' width='540' height='8' rx='4' fill='rgba(110,84,64,0.16)'/>
  <rect x='130' y='882' width='54' height='8' rx='4' fill='#c96b3b'/>
  <circle cx='184' cy='886' r='8' fill='#c96b3b'/>

  <rect x='820' y='332' width='560' height='360' rx='28' fill='url(#panel)' stroke='rgba(79,54,33,0.12)' filter='url(#shadow)'/>
  <text x='890' y='394' font-family='Arial,sans-serif' font-size='12' letter-spacing='4' font-weight='700' fill='#9b8b7c'>KNOWLEDGE ROUTING</text>
  <text x='890' y='438' font-family='Arial,sans-serif' font-size='34' font-weight='700' fill='#1f1a17'>目标文件夹管理</text>
  <text x='890' y='470' font-family='Arial,sans-serif' font-size='15' fill='#6c5c4e'>常用知识库目录可以预先登记，便于后续扩展路由策略。</text>
  <rect x='860' y='500' width='480' height='54' rx='18' fill='rgba(255,255,255,0.46)' stroke='rgba(110,84,64,0.16)' stroke-dasharray='4 4'/>
  <text x='882' y='533' font-family='Arial,sans-serif' font-size='13' fill='#6c5c4e'>维护可复用的飞书目录清单，后续可直接复用到自动分类与 AI 路由中。</text>
  <rect x='860' y='574' width='480' height='60' rx='22' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='884' y='600' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>技术文档</text>
  <text x='884' y='620' font-family='monospace' font-size='12' fill='#9b8b7c'>fldcn_tech_xxxxx</text>
  <rect x='1248' y='589' width='68' height='30' rx='14' fill='rgba(255,255,255,0.5)' stroke='rgba(79,54,33,0.12)'/>
  <text x='1267' y='608' font-family='Arial,sans-serif' font-size='12' font-weight='700' fill='#1f1a17'>删除</text>
  <rect x='860' y='646' width='480' height='60' rx='22' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='884' y='672' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>AI 研究</text>
  <text x='884' y='692' font-family='monospace' font-size='12' fill='#9b8b7c'>fldcn_ai_xxxxxx</text>
  <rect x='1248' y='661' width='68' height='30' rx='14' fill='rgba(255,255,255,0.5)' stroke='rgba(79,54,33,0.12)'/>
  <text x='1267' y='680' font-family='Arial,sans-serif' font-size='12' font-weight='700' fill='#1f1a17'>删除</text>

  <rect x='820' y='718' width='560' height='234' rx='28' fill='url(#panel)' stroke='rgba(79,54,33,0.12)' filter='url(#shadow)'/>
  <text x='890' y='780' font-family='Arial,sans-serif' font-size='12' letter-spacing='4' font-weight='700' fill='#9b8b7c'>CAPTURE BEHAVIOR</text>
  <text x='890' y='824' font-family='Arial,sans-serif' font-size='34' font-weight='700' fill='#1f1a17'>解析与兜底策略</text>
  <text x='890' y='856' font-family='Arial,sans-serif' font-size='15' fill='#6c5c4e'>控制特殊页面的抓取行为，让产出更加完整、鲁棒。</text>
  <rect x='860' y='882' width='480' height='60' rx='22' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='884' y='908' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>保存 AI 思考过程</text>
  <text x='884' y='928' font-family='Arial,sans-serif' font-size='13' fill='#6c5c4e'>适用于 DeepSeek R1 等会输出 reasoning 的场景。</text>
  <rect x='1298' y='903' width='16' height='16' rx='4' fill='#c96b3b'/>

  <rect x='100' y='966' width='640' height='126' rx='24' fill='url(#soft)' stroke='rgba(110,84,64,0.08)'/>
  <text x='130' y='1000' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>连接测试</text>
  <text x='130' y='1024' font-family='Arial,sans-serif' font-size='13' fill='#6c5c4e'>发送测试请求，确认接口、模型与鉴权信息是否可用。</text>
  <rect x='570' y='986' width='140' height='42' rx='18' fill='rgba(255,255,255,0.5)' stroke='rgba(79,54,33,0.12)'/>
  <text x='600' y='1012' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#1f1a17'>测试 LLM 连接</text>
  <rect x='130' y='1042' width='198' height='34' rx='17' fill='rgba(186,76,65,0.1)'/>
  <text x='152' y='1064' font-family='Arial,sans-serif' font-size='14' font-weight='700' fill='#ba4c41'>LLM_API_ERROR: 401</text>
</svg>`;

async function render(svg, name) {
  await sharp(Buffer.from(svg)).png().toFile(path.join(outDir, name + '.png'));
  console.log(name + ': ' + Buffer.from(svg).length + ' bytes svg');
}

(async () => {
  await render(popupDefault, 'popup-default');
  await render(popupProc, 'popup-processing');
  await render(popupSuccess, 'popup-success');
  await render(optionsPage, 'options-page');
  console.log('All screenshots generated');
})();
