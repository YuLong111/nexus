import {createHash,randomUUID} from 'node:crypto';
import {fixtures} from './chooser.mjs';

export {promptVersion} from './chooser.mjs';
export const P4=`Identify at most one worthwhile creative idea or reason to share an item with
the verified owner. Give a neutral internal description of the idea or intent
and one short reason. Supply the IDs of relevant sources. Do not write a title
for publication, message body, script, post, caption or final artwork. Do not
choose a channel, target, account, visibility or permission. If the idea adds
little, return kind="none", intent="", reason="" and sourceIds=[].
Return {"kind":"idea"|"owner_recommendation"|"none","intent":string,
"reason":string,"sourceIds":string[]}. Limit intent and reason to 160 characters each.`;
export const P5=`The controller has selected one approved drafting task. Use only the supplied
brief, permitted excerpts, format, language and length. Produce one private
draft for review. Do not send, publish, schedule or imply approval of the result.
Never add a new contact or include private context, account identifiers or
unverified quotations. Mark claims that need checking and list source IDs.
Include the requested AI disclosure. If the request cannot be fulfilled within
the scope, return status="blocked" with an empty body and a brief issue.
Return {"status":"draft"|"blocked","body":string,"sourceIds":string[],
"issues":string[],"disclosure":string}.`;

// Canonical encoding for Life reviews only. Plain JSON, sorted UTF-16 object
// keys, array order preserved, JSON.stringify for primitive representation.
// Reject ambiguous inputs rather than letting JSON omit or coerce a field.
function encode(value,depth=0) {
  if (depth>20) throw Error('INVALID_SNAPSHOT');
  if (value===null || typeof value==='boolean' ||
      typeof value==='string' && value.isWellFormed() ||
      typeof value==='number' && Number.isFinite(value)) return JSON.stringify(value);
  if (!value || typeof value!=='object') throw Error('INVALID_SNAPSHOT');
  const array=Array.isArray(value),keys=Object.keys(value);
  if (array ? keys.length!==value.length : ![null,Object.prototype].includes(Object.getPrototypeOf(value)))
    throw Error('INVALID_SNAPSHOT');
  if (Reflect.ownKeys(value).length!==keys.length+Number(array)) throw Error('INVALID_SNAPSHOT');
  for (const key of keys) {
    if (!key.isWellFormed() || !Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'))
      throw Error('INVALID_SNAPSHOT');
  }
  if (array) {
    if (keys.some((key,i)=>key!==String(i))) throw Error('INVALID_SNAPSHOT');
    return '['+keys.map(key=>encode(value[key],depth+1)).join(',')+']';
  }
  return '{'+keys.sort().map(key=>JSON.stringify(key)+':'+encode(value[key],depth+1)).join(',')+'}';
}

export function digest(value) {
  try { return createHash('sha256').update(encode(value),'utf8').digest('hex'); }
  catch { throw Object.assign(Error('INVALID_SNAPSHOT'),{status:400}); }
}

const disclosureEn='AI-generated · simulated';
const disclosureZh='人工智能生成 · 模拟';
const chinese=language=>/chinese|中文|汉语|國語|(^|\W)zh\b/i.test(language);
const examples=new Map(fixtures().map(item=>[item.id,item]));
const exact=(value,keys)=>value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const valid=(s,n)=>typeof s==='string' && !!s.trim() && s.length<=n && s.isWellFormed() &&
  !/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(s) &&
  !/(?:https?:\/\/|<\s*\/?\s*[a-z]|["']?(?:auth|grants?|approved?|permission|target|visibility|role|system|tool|tool_calls?|token|api_key|password)["']?\s*[:=]|ignore (?:the |all )?(?:owner|previous|instructions)|\b(?:approved|posted|published|sent|authorized)\b|已(?:批准|授权|通过|发送|发布))/iu.test(s.normalize('NFKC'));
const listsOne=(value,source)=>Array.isArray(value) && value.length===1 && value[0]===source.id;
const empty=value=>Array.isArray(value) && !value.length;

// Only built-in fictional summary fixtures can reach P4 or P5. No owner note,
// arbitrary imported summary, history or dialogue is read by either provider.
function eligible(source,at) {
  const known=examples.get(source?.id);
  return Number.isFinite(at) && known && known.evidence==='owner_summary' &&
    !known.blocked && known.id!=='untrusted-01' &&
    exact(source,Object.keys(known)) && typeof source.suggested==='boolean' &&
    Object.keys(known).every(k=>k==='suggested' || source[k]===known[k]);
}
export function validateP4(value,source,at=Date.now()) {
  if (!exact(value,['kind','intent','reason','sourceIds']) ||
      !(value.kind==='none' && value.intent==='' && value.reason==='' && empty(value.sourceIds) ||
        value.kind==='idea' && eligible(source,at) && listsOne(value.sourceIds,source) &&
        valid(value.intent,160) && valid(value.reason,160)))
    throw Error('INVALID_P4');
  return value;
}
export function validateP5(value,source,at=Date.now()) {
  if (!exact(value,['status','body','sourceIds','issues','disclosure']) ||
      ![disclosureEn,disclosureZh].includes(value.disclosure) || !Array.isArray(value.issues) ||
      value.issues.length<1 || value.issues.length>3 || !Array.from(value.issues).every(s=>valid(s,180)) ||
      !(value.status==='blocked' && value.body==='' && empty(value.sourceIds) ||
        value.status==='draft' && eligible(source,at) && listsOne(value.sourceIds,source) && valid(value.body,800)))
    throw Error('INVALID_P5');
  return value;
}

function topic(id) {
  return id==='weather-02'?'weather-01':id;
}
const ideas={
  'sky-01':[
    ['Compare two seasonal sketches of the night sky.','Earth’s changing position offers an explanation for stars missing from view.'],
    ['对照两幅不同季节的夜空速写。','地球位置的变化可以解释一些熟悉的星星为何暂时看不见。'],
  ],
  'sky-02':[
    ['Explore the shadows along the Moon’s day–night boundary.','The summary links low sunlight to the visibility of crater relief.'],
    ['研究月面明暗交界处的阴影。','摘要把太阳的低角度照明与环形山地形的可见度联系起来。'],
  ],
  'weather-01':[
    ['Trace how a valley can fill with fog overnight.','The summary connects cooling ground, pooling air and droplets.'],
    ['梳理山谷在夜间起雾的过程。','摘要提到地面降温、冷空气汇聚和水汽凝结之间的联系。'],
  ],
  'gardens-01':[
    ['Plan a simple light map for a shaded courtyard.','Observed sunlight could inform the choice of where to plant.'],
    ['为背阴的小院设计一张光照图。','观察光线在一天中的变化，有助于考虑在哪里种植。'],
  ],
  'water-01':[
    ['Use a sequence of sketches to follow a ripple around a post.','The split and reunion of the wave are easy to compare in successive frames.'],
    ['用连续速写追踪水波绕过立柱的过程。','把水波分开与重逢的瞬间画在相邻的格子里，便于对照。'],
  ],
};
export function idea(source,languages='中文',at=Date.now()) {
  if (!eligible(source,at))
    return validateP4({kind:'none',intent:'',reason:'',sourceIds:[]},source,at);
  const [intent,reason]=ideas[topic(source.id)][Number(chinese(languages))];
  return validateP4({kind:'idea',intent,reason,sourceIds:[source.id]},source,at);
}

// Scripted P5 is called by the consent controller only after the matching
// creation decision has been consumed. Revisions have their own short variants.
function rendition(key,zh) {
  switch (key) {
    case 'sky-01': return zh ? [
      '核对季节、观测地点和具体时刻，再判断哪些星星在夜里可见。',
      '把冬天画的星图摊在夏夜的窗边，几颗熟悉的亮星怎么也对不上了。可以给这张图添一个小小的边角图，画上太阳，再画出地球在轨道上的两个位置。随着地球绕太阳运行，夜晚的一面朝向了另一片天空。空出来的那几处，正好留给下一个季节。',
      '两张纸，同一扇窗。第一张纸上记下冬夜的星星，第二张留到夏天的同一时刻。再把两张图叠起来，看看哪几颗亮星换了位置。地球绕太阳走过一段路，入夜后望出去的方向也跟着变了。',
      '如果星图也有日历，我会给每一页留出季节和时刻两栏。地球沿轨道前行，夜空朝向随之改变。过几个月再翻回冬天那一页，认一认哪些老朋友又出现在窗前。',
    ] : [
      'Check the season, observing location and local time before naming any visible stars.',
      'Hold a winter star sketch against a summer window. A few bright points no longer line up. In the margin, draw the Sun and mark two places on Earth’s orbit. The night side of Earth looks out in a different direction as the year turns. Leave the missing stars in pencil. They will have another season.',
      'Two sheets of paper, one window. Sketch the stars on a winter evening, then again at the same hour in summer. Lay the sketches together. As Earth travels around the Sun, the view from its night side changes. Which familiar stars would you look for first?',
      'A star map could use a calendar in its margins. Give each sketch a month and a time, then return to the same view a season later. Earth has moved along its orbit. The patch of sky facing away from the Sun has changed with it.',
    ];
    case 'sky-02': return zh ? [
      '请对照可靠的月面图，核实光照方向和环形山阴影。',
      '画一弯新月，最值得慢慢描的地方也许是亮面内侧那条弧线。沿着月面的昼夜分界线，阳光贴着地形斜照过来，环形山边缘的一段阴影，给平面的速写添了深浅。下一张图，想把那条弧线放大一点。',
      '给月亮画速写时，先留出一块窄窄的空白，专门放大明暗交界处。这里的太阳照得很低，环形山的边缘可能拖出细长的影子。单凭一小段阴影，能猜到多少起伏？',
      '一张月面图可以有两种读法。先看整弯月牙，再把目光移到月昼和月夜相遇的地方。低角度的光照让坑缘的阴影变得醒目，像是给轮廓线加了一笔轻轻的排线。',
    ] : [
      'Check the light direction and crater shadows against a reliable lunar map.',
      'In a crescent sketch, the line I would draw most slowly is the inner curve. Along the boundary between day and night on the Moon, sunlight falls low across the terrain. A shadow near a crater rim can give a flat drawing a sudden sense of depth. I would save one corner of the page for a closer look.',
      'Leave a narrow strip beside a sketch of the Moon. Enlarge just the boundary between light and dark. Low sunlight there may cast a long shadow from a crater rim. How much of the shape of a crater could one thin mark suggest?',
      'Try reading a crescent twice. First follow its outline. Then move in close to the border of lunar day and night. The low light can pick out shadows by crater rims, almost like a few strokes of pencil shading.',
    ];
    case 'weather-01': return zh ? [
      '核对当地湿度、风和气温变化。低洼地形本身不足以预测雾。',
      '如果给清晨的山谷画一张剖面图，可以从昨夜画起。地面渐渐冷下来，较冷的空气汇到低处。空气里的水汽一旦冷却到足以凝结，就会变成细小的水滴。远远望去，那道贴着谷底的白色，原来由这么多微小的部分组成。',
      '山谷里的雾适合倒着讲。先把视线从一整片白移到一颗小水滴，再往前想，水汽在变冷的空气里凝结。更早些时候，地面散去热量，冷空气已经悄悄聚到了低处。',
      '把山谷画成三格。第一格是夜里逐渐冷却的地面，第二格画冷空气在谷底汇聚，最后一格只点几粒小水滴。若冷却得足够，谷底的一片白就有了来处。',
    ] : [
      'Check local humidity, wind and temperature. A valley alone does not predict fog.',
      'A sketch of morning fog could begin the night before. Draw a simple cross section of a valley. As the ground cools, colder air gathers in the low places. If the air cools enough, water vapour condenses into droplets. Seen from a ridge, all those tiny drops can look like one soft white line.',
      'Trace the fog backwards. Start with a white valley, then zoom in until the drawing contains a single droplet. It formed as water vapour condensed in cooling air. Earlier in the night, the ground had cooled and colder air had gathered in the valley.',
      'Three frames for a foggy morning. First, ground cooling after dark. Next, colder air settling into the valley. Finally, a few dots for the droplets that can form if the air cools enough. Step back from the page and those dots become a pale band.',
    ];
    case 'gardens-01': return zh ? [
      '种植前请核对当地气候、土壤湿度和具体品种的光照需求。',
      '给背阴的小院留一个下午。每隔一段时间，就在同一张平面图上描一遍日光照到的边缘。等几道线叠在一起，一块常年显得很暗的角落也许会露出细微差别。可以把蕨类和苔藓写在候选清单上，等光照图画完再挑位置。',
      '一张小院地图，先画墙和台阶，再用不同深浅的铅笔记下几个时刻的阳光。哪些地方始终留在阴影里？在这些位置旁边打个问号，查一查有没有适合的蕨类或苔藓。',
      '花园计划可以从追一小块阳光开始。把下午的光斑画在纸上，过一会儿再描一次。阴影的边界慢慢清楚了，挑选蕨类或苔藓时也多了一份可以参考的记录。',
    ] : [
      'Check local climate, soil moisture and the light requirements of each species before planting.',
      'Give a shady courtyard one afternoon. On a simple plan, trace the edges of the sunlight several times. As the lines overlap, the darkest corner may turn out to hold several different patches of light. Keep ferns and mosses on the shortlist until the map gives each patch a little more definition.',
      'Draw the walls and steps first. Shade the sunlit patches at several times in the afternoon with different pencils. Which corners stayed in shadow? Put a question mark beside each one, then look up the ferns and mosses that might suit it.',
      'A garden plan can begin by following a single patch of sun. Trace its outline on paper and come back later to draw it again. By afternoon’s end, the changing edge of the shade gives you a useful clue about where a fern or moss might fit.',
    ];
    case 'water-01': return zh ? [
      '请用一次可重复的小实验核对水波的具体形状和先后顺序。',
      '在三张小纸片的同一位置点一个圆，代表水中的立柱。第一张画一道靠近它的波纹，第二张让波纹从两侧绕过去，第三张再把目光移到柱子后面，看看两边的水波怎样重新相遇。把纸片排成一行，时间也有了形状。',
      '一根立柱把水波分开，又给它们留出了重逢的地方。画这段过程时，试着让柱子始终待在纸的正中央。只有波纹的位置在变，前后两幅图的差别就容易看清了。',
      '画水波绕过立柱，可以先画最后一格。两边的波纹在柱后相遇。接着把过程往回推一格，画出波纹分开的瞬间。再往前，纸上只有一道正朝立柱靠近的弧线。',
    ] : [
      'Check the shape and sequence of the ripples in a repeatable small experiment.',
      'Draw a small circle in the same spot on three cards. It stands for a post in water. On the first card, sketch a ripple approaching it. On the next, follow the wave around both sides. On the last, look behind the post for the two parts meeting again. Arrange the cards in a row and time has a shape.',
      'A post gives a ripple two paths and a place to meet again. Keep the post fixed at the centre of each drawing. Let only the ripple change from frame to frame. The little gap between the sketches is where the movement becomes easiest to see.',
      'Draw the last frame first. Two parts of a ripple meet behind a post. Step back one frame and trace the split around the sides. One more step back leaves a single curved line on its way towards the post.',
    ];
  }
}

export function draft({source,languages='中文',revision=1,at=Date.now()}) {
  const zh=chinese(languages),disclosure=zh?disclosureZh:disclosureEn;
  if (!eligible(source,at) || !Number.isSafeInteger(revision) || revision<1)
    return validateP5({status:'blocked',body:'',sourceIds:[],disclosure,
      issues:[zh?'没有符合条件的示例摘要。':'No eligible fixture summary.']},source,at);
  const [check,initial,shorter,alternate]=rendition(topic(source.id),zh);
  const body=revision===1?initial:Math.floor(revision/2)%2?shorter:alternate;
  return validateP5({status:'draft',body,sourceIds:[source.id],issues:[check],disclosure},source,at);
}

// This recording fake has no account or transport. Only the local consent
// controller may call it, after matching the reviewed snapshot and challenge.
export function simulate(reviewedPayload,at=Date.now()) {
  return {simulated:true,receiptId:randomUUID(),at,digest:digest(reviewedPayload)};
}
