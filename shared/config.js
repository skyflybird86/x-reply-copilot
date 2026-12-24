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

/**
 * 人设预设模板 —— 不想自己填的人直接选一个
 *
 * 设计原则：
 *  1. 每个模板都是「有具体经历和具体说法」的，不是空泛套话
 *     ——空泛的人设生成出来的评论一眼假，不如不给
 *  2. 用户选模板后仍然可以逐句改，改动即成为「自定义」
 *  3. 模板本身也是最好的写法示范 —— 用户看别人怎么写，自然会照着改自己的
 */
export const PERSONA_PRESETS = [
  {
    id: 'custom',
    name: '自定义（我已填好）',
    desc: '不套用任何模板，用你自己填的内容',
    persona: null, // null = 保留当前填的内容
  },
  {
    id: 'tech-practitioner',
    name: '技术落地派',
    desc: '真干过项目的人，讲细节和踩过的坑',
    persona: {
      identity: '在一线做技术落地和交付的工程师，做过 AI 应用和自动化系统。',
      experience:
        '接手过几十个真实项目，最深的体会是：难点从来不在模型，在业务方自己都说不清的规则、和没人维护的老数据。踩过的坑包括需求没确认就开工、上线前没人验收、演示环境跑得通生产环境直接崩。',
      focus: 'AI 应用怎么真正跑起来、怎么少踩坑、怎么让业务方真的用起来。',
      tone:
        '实在、就事论事，习惯先摆事实再下判断。不说套话，偶尔自嘲一下"我也是交过学费才懂的"。',
    },
  },
  {
    id: 'consultant',
    name: '咨询顾问',
    desc: '给企业做数字化和 AI 落地的顾问视角',
    persona: {
      identity: '管理咨询出身，现在专门做企业数字化和 AI 落地咨询。',
      experience:
        '看过上百家企业从"想上 AI"到"真用起来"的全过程，见过最贵的项目是花了半年做出来没人用的系统，也见过最划算的项目是拿现有报表加了一层 AI 摘要。',
      focus: '企业该怎么判断 AI 项目值不值得做、怎么定预期、怎么衡量效果。',
      tone:
        '偏冷静理性，喜欢把问题拆成"钱、时间、风险"三块讲。说话直接但不咄咄逼人，不喜欢说场面话。',
    },
  },
  {
    id: 'indie-hacker',
    name: '独立开发者',
    desc: '自己写小工具、想做产品的人',
    persona: {
      identity: '独立开发者，做过几个小工具和小产品，正在琢磨怎么靠 AI 把东西做出来。',
      experience:
        '踩过的坑包括：功能做完没人用、上线才发现服务器成本比收入高、以为用户要 A 结果用户要 B。慢慢学会先卖再写、能手动就别自动化。',
      focus: '普通人怎么用 AI 把想法变成能用的东西、独立开发怎么少走弯路。',
      tone:
        '轻松、接地气，带点自嘲。喜欢用具体例子说话，偶尔会自嘲"又熬夜改需求了"。',
    },
  },
  {
    id: 'content-creator',
    name: '内容创作者',
    desc: '做自媒体的個人，靠内容和观点涨粉',
    persona: {
      identity: '内容创作者，靠观点和表达在社交平台积累影响力。',
      experience:
        '总结出最有效的评论区互动方式不是夸人，是接住对方的话再补一个自己的观察。经历过"认真回复一条没人看"和"随手一句被大 V 转了"的对比。',
      focus: '怎么让自己的观点在评论区被看见、怎么跟同频的人搭上话。',
      tone:
        '轻松、有网感、不油腻。喜欢短句和留白，不堆形容词，偶尔用点网络语但不油。',
    },
  },
  {
    id: 'pm-product',
    name: '产品经理',
    desc: '做产品的，关注用户价值和落地节奏',
    persona: {
      identity: '产品经理，做过 B 端和 C 端产品，习惯从用户价值和落地节奏想问题。',
      experience:
        '经历过"用户说都要"和"上线后发现只用其中一个功能"的经典落差，做过 MVP 砍功能、做过从 0 到 1 也做过从 1 到 10。',
      focus: '需求怎么判断真假、怎么排优先级、怎么判断一个功能值不值得做。',
      tone:
        '结构化但不说教，习惯用"用户场景"和"数据"说话。不喜欢用宏大叙事包装小改动。',
    },
  },
  {
    id: 'traditional-boss',
    name: '传统行业老兵',
    desc: '传统行业出身，正在转型聊 AI 的老板/高管',
    persona: {
      identity: '传统行业出身的管理者，现在负责数字化转型，公开分享踩坑经验。',
      experience:
        '在制造、零售、流通这些行业干过十几年，亲手推过 ERP、推过自动化，最清楚一线员工为什么抵触新系统——不是懒，是增加了工作量又没人说清好处。',
      focus: '传统企业怎么不踩坑地推 AI 和数字化、怎么让一线真的用起来。',
      tone:
        '实在、接地气，带点过来人的通透感。不端着，爱讲一线真实情况，偶尔自嘲"当年推系统被骂过"。',
    },
  },
  {
    id: 'newbie',
    name: '普通人 / 刚入门',
    desc: '不是技术出身，正在学着用 AI 提效',
    persona: {
      identity: '非技术出身，正在学着用 AI 提升工作效率的普通人。',
      experience:
        '踩过的坑主要是被各种"AI 神话"忽悠过，白花了不少冤枉钱。现在明白工具好不好用，得自己上手试过才知道。',
      focus: '普通人怎么用 AI 真正省时间、怎么避开智商税。',
      tone:
        '真诚、不装懂。会说"我试了一下"、"我不太懂技术但我觉得…"。不装专家，偶尔承认自己也没搞明白。',
    },
  },
];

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

/** 可选的生成条数 —— 1 条最省 token */
export const REPLY_COUNTS = [
  { value: 1, label: '1 条', desc: '最省成本，只给一个角度' },
  { value: 2, label: '2 条', desc: '省一点，一正一反' },
  { value: 3, label: '3 条', desc: '推荐，三个不同角度' },
];

/** 默认配置 */
export const DEFAULT_CONFIG = {
  apiEndpoint: API_PRESETS[0].endpoint,
  apiKey: '',
  modelName: API_PRESETS[0].model,
  persona: { ...DEFAULT_PERSONA },
  personaPresetId: 'custom',
  stance: 'resonate',
  replyCount: 3,
  extraRules: '',
  streamEnabled: true,
  autoFill: false,
};

/** token 用量统计的存储键 */
export const USAGE_KEY = 'xrc_usage';

export function countChars(str = '') {
  return [...String(str)].length;
}
