/**
 * Prompt 引擎与输出解析测试
 */
import { ROOT, createAssert } from './helpers.mjs';
import path from 'path';
import { pathToFileURL } from 'url';

const t = createAssert();

const { buildSystemPrompt, buildUserPrompt, parseResults } = await import(
  pathToFileURL(path.join(ROOT, 'shared/prompt.js')).href
);
const { STANCES, DEFAULT_PERSONA, AI_TONE_WORDS, REPLY_COUNTS } = await import(
  pathToFileURL(path.join(ROOT, 'shared/config.js')).href
);

const persona = { identity: 'a', experience: 'b', focus: 'c', tone: 'd' };

console.log('\n【1】系统提示词组装');
{
  const sp = buildSystemPrompt({ persona, stance: 'resonate', replyCount: 3, extraRules: '' });
  t.check('注入了身份', sp.includes('a') && !sp.includes('{{USER_IDENTITY}}'));
  t.check('无残留占位符', !/\{\{[^}]+\}\}/.test(sp), (sp.match(/\{\{[^}]+\}\}/g) || []).join(','));
  t.check('包含去 AI 味铁律', sp.includes('去 AI 味的死命令'));
  t.check('包含长度约束', sp.includes('40～120 字'));
  t.check('包含倾向说明', sp.includes(STANCES.resonate.label));
}

console.log('\n【2】条数联动');
{
  for (const n of [1, 2, 3]) {
    const sp = buildSystemPrompt({ persona, stance: 'resonate', replyCount: n, extraRules: '' });
    t.check(`${n} 条：写明条数`, sp.includes(`请直接给出 ${n} 条`));
    t.check(`${n} 条：输出格式块数正确`, (sp.match(/---角度\d+：/g) || []).length === n,
      String((sp.match(/---角度\d+：/g) || []).length));
  }
  const sp1 = buildSystemPrompt({ persona, stance: 'resonate', replyCount: 1, extraRules: '' });
  t.check('1 条时用单条引导语', sp1.includes('挑最狠的角度'));
  const sp3 = buildSystemPrompt({ persona, stance: 'resonate', replyCount: 3, extraRules: '' });
  t.check('3 条时用差异化要求', sp3.includes('必须真实不同'));
}

console.log('\n【3】额外要求');
{
  const sp = buildSystemPrompt({ persona, stance: 'resonate', replyCount: 3, extraRules: '别提产品名' });
  t.check('额外要求被注入', sp.includes('别提产品名'));
  t.check('标注为用户额外要求', sp.includes('用户额外要求'));
}

console.log('\n【4】user prompt');
{
  const up = buildUserPrompt('推文正文内容', '补充上下文');
  t.check('包含推文正文', up.includes('推文正文内容'));
  t.check('包含补充上下文', up.includes('补充上下文'));
  const up2 = buildUserPrompt('只有正文');
  t.check('没上下文时不加空段', !up2.includes('补充上下文'));
}

console.log('\n【5】输出解析');
{
  const cases = [
    ['标准格式', '---角度1：同行补刀\n第一条内容。\n\n---角度2：亲身踩坑\n第二条内容。\n\n---角度3：金句\n第三条内容。', 3],
    ['ANGLE格式', '---ANGLE:业务视角\n第一条\n\n---ANGLE:反常识\n第二条\n\n---ANGLE:金句\n第三条', 3],
    ['编号列表', '1. 第一条\n2. 第二条\n3. 第三条', 3],
    ['破折号列表', '- 第一条\n- 第二条\n- 第三条', 3],
    ['无分隔整块', '就一句话回复，不带格式。', 1],
    ['带前言', '好的，我来帮你生成：\n\n---角度1：干货\n第一条\n\n---角度2：共鸣\n第二条', 2],
    ['单行有标签', '---角度1：短评\n这是一条单行的回复正文。', 1],
    ['单行无标签', '这是一条单行但没有角度标签的回复。', 1],
    ['中文括号标签', '---【同行视角】\n用括号标的标签也要能认出来。', 1],
  ];
  for (const [name, raw, expect] of cases) {
    const r = parseResults(raw);
    t.check(`${name} → ${expect} 条`, r.length === expect, `实际 ${r.length}`);
  }
}

console.log('\n【5.5】长文本截断');
{
  const long = 'A'.repeat(10000);
  const up = buildUserPrompt(long);
  t.check('超长文本被截断', up.length < 6000, `长度 ${up.length}`);
  t.check('保留了开头', up.includes('AAAA'));
  t.check('标注了省略', up.includes('省略'), up.slice(0, 200));
  const short = buildUserPrompt('短正文');
  t.check('短文本不截断', short.includes('短正文') && !short.includes('省略'));
}

console.log('\n【6】标签提取');
{
  const r = parseResults('---角度1：同行补刀\n内容一\n\n---角度2：亲身踩坑\n内容二');
  t.check('第一个标签正确', r[0].angle === '同行补刀', r[0].angle);
  t.check('第二个标签正确', r[1].angle === '亲身踩坑', r[1].angle);
}

console.log('\n【7】配置完整性');
{
  t.check('人设默认四段齐全',
    ['identity', 'experience', 'focus', 'tone'].every((k) => DEFAULT_PERSONA[k]?.length > 10));
  t.check('AI 味词库分两级',
    AI_TONE_WORDS.some((x) => x.level === 'hard') && AI_TONE_WORDS.some((x) => x.level === 'soft'));
  t.check('词库无重复',
    new Set(AI_TONE_WORDS.map((x) => x.word)).size === AI_TONE_WORDS.length);
  t.check('条数选项覆盖 1/2/3',
    REPLY_COUNTS.map((c) => c.value).join(',') === '1,2,3');
}

process.exit(t.summary());
