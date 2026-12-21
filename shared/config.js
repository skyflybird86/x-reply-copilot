/**
 * 共享配置层 —— sidepanel / options 共用
 * 这个文件是「可分享部分」：别人拿去用只需要改 DEFAULT_PERSONA 四句话
 */

export const STORAGE_KEY = 'xrc_config';

/** 默认人设卡：胖叔版（分享给别人的时候，让对方只改这四句） */
export const DEFAULT_PERSONA = {
  identity: '40岁、在广州的 AI 前线部署工程师（FDE）& 独立开发者，前大厂/名企 IT 项目总监。',
  experience:
    '有 15 年传统企业数字化实战经验，给零售、制造等头部企业落地过 AI Agent、知识库和自动化工作流；现在自己也在折腾各种小工具（Chrome 插件、小程序、AI SaaS）和出海尝试，同时从零起号做自媒体。',
  focus:
    'AI 真实业务落地、大模型应用交付、独立开发防坑、普通人怎么用 AI 搞钱和做自媒体。',
  tone:
    '接地气、实在、带点过来人的通透感和轻微自嘲。信奉“实测先于观点，没跑通的 PPT 都是废话”。平时说话像在广州大排档喝茶聊天，不端着，直击痛点。',
};

/** API 预设：一键填入，省得新手查文档 */
export const API_PRESETS = [
  {
    name: 'DeepSeek（便宜够用，推荐）',
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    model: 'deepseek-chat',
  },
  {
    name: '硅基流动 SiliconFlow',
    endpoint: 'https://api.siliconflow.cn/v1/chat/completions',
    model: 'Qwen/Qwen2.5-7B-Instruct',
  },
  {
    name: 'OpenRouter（多模型聚合）',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'anthropic/claude-3.5-sonnet',
  },
  {
    name: 'OpenAI 官方',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
  },
  {
    name: 'Google Gemini（OpenAI 兼容）',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-2.0-flash',
  },
  {
    name: 'Moonshot Kimi',
    endpoint: 'https://api.moonshot.cn/v1/chat/completions',
    model: 'moonshot-v1-8k',
  },
  {
    name: '本地 Ollama（完全免费）',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'qwen2.5:7b',
  },
];

/** 互动倾向：对应侧边栏的四个胶囊 */
export const STANCES = {
  resonate: {
    label: '高赞共鸣',
    short: '共鸣',
    angles: ['共鸣·同行视角', '共鸣·亲身经历', '共鸣·一句话金句'],
    guide:
      '目标是让原博主觉得“懂我”，让路人觉得“这个人说的话有分量”。选一个最能接住原帖情绪的角度，别绕开话题自说自话。',
  },
  expert: {
    label: '补充干货',
    short: '干货',
    angles: ['干货·具体做法', '干货·踩过的坑', '干货·细节/数字'],
    guide:
      '目标是显得“真干过这活”。必须落到可复用的具体信息：步骤、工具、参数、数字、踩过的坑。空泛的方法论一律不要。',
  },
  counter: {
    label: '温和反驳',
    short: '反驳',
    angles: ['反例·具体场景', '边界·条件修正', '补充·其实两种都对'],
    guide:
      '目标是“温和地不同意”。先承认原帖成立的部分，再给出反例或适用边界。禁止抬杠腔、禁止人身针对、禁止结尾教育别人。',
  },
  humor: {
    label: '幽默短评',
    short: '幽默',
    angles: ['自嘲·亲历梗', '共鸣·扎心一句', '反常识·轻吐槽'],
    guide:
      '目标是抢评论区前排。可以用梗、自嘲、扎心，但要有信息量，纯玩梗会被当水评论。仍然禁止 AI 腔。',
  },
};

/**
 * AI 味词库 —— 用于生成后的本地自检提醒
 *
 * 分两级，只在侧边栏提示，不自动改写：
 *  - hard：真正的 AI 腔调/空洞词，命中就该改
 *  - soft：中文里常用的行业词，命中只做轻提醒（避免"对齐""痛点"这类正常词被误伤）
 *
 * 注意：词库宁可漏报也不要误报。误报多了用户会麻木，工具就废了。
 */
export const AI_TONE_WORDS = [
  // —— hard：明确的 AI 腔 ——
  { word: '总而言之', level: 'hard' },
  { word: '值得注意的是', level: 'hard' },
  { word: '不得不说', level: 'hard' },
  { word: '深有同感', level: 'hard' },
  { word: '赋能', level: 'hard' },
  { word: '抓手', level: 'hard' },
  { word: '闭环', level: 'hard' },
  { word: '底层逻辑', level: 'hard' },
  { word: '未来可期', level: 'hard' },
  { word: '干货满满', level: 'hard' },
  { word: '综上所述', level: 'hard' },
  { word: '太牛了', level: 'hard' },
  { word: '说得太对了', level: 'hard' },
  { word: '受益匪浅', level: 'hard' },
  { word: '一起来看看', level: 'hard' },
  { word: '带你了解', level: 'hard' },
  { word: '干货分享', level: 'hard' },

  // —— soft：行业口语，正常用法，只是"留意一下" ——
  { word: '本质上', level: 'soft' },
  { word: '核心在于', level: 'soft' },
  { word: '真正重要的是', level: 'soft' },
  { word: '让我们一起', level: 'soft' },
  { word: '一起探讨', level: 'soft' },
  { word: '颗粒度', level: 'soft' },
  { word: '方法论沉淀', level: 'soft' },
  { word: '降本增效', level: 'soft' },
  { word: '护城河', level: 'soft' },
  { word: '认知升级', level: 'soft' },
  { word: '破局', level: 'soft' },
];

/** 评论长度约束（字符）—— 只做柔性提示 */
export const LEN_MIN = 40;
export const LEN_MAX = 120;

/** 默认配置 */
export const DEFAULT_CONFIG = {
  apiEndpoint: API_PRESETS[0].endpoint,
  apiKey: '',
  modelName: API_PRESETS[0].model,
  persona: { ...DEFAULT_PERSONA },
  stance: 'resonate',
  extraRules: '',
  streamEnabled: true,
  autoFill: false,
};

export function countChars(str = '') {
  return [...String(str)].length;
}
