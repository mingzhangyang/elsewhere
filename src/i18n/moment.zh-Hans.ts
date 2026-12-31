import type { MomentMessages } from './moment.en';
import { formatters } from './format';

const f = formatters('zh-Hans', 'generic');

/** 分享弹窗、纪念明信片与高清月相图的简体中文文案，作为独立单语 chunk 按需加载。 */
const zh: MomentMessages = {
  share: {
    eyebrow: '留住这一刻',
    title: '分享这片天空',
    close: '关闭分享',
    includes: ({ focus, customWeather }) =>
      `此链接包含地点、精确时间、${focus ? `以${focus}为中心的` : ''}视角、图层${customWeather ? '和自定义天气' : ''}。`,
    device: ({ latitude, longitude, received = false }) =>
      `它包含${received ? '分享者' : '你'}设备的精确坐标：${f.number(latitude, 5)}, ${f.number(longitude, 5)}。只有在你愿意让对方看到这个位置时才分享。`,
    deviceRounded: ({ latitude, longitude }) =>
      `此链接中的位置已粗略到约 10 公里（${f.number(latitude, 1)}, ${f.number(longitude, 1)}）。`,
    precise: '分享我的精确位置',
    preciseReceived: '分享精确位置',
    arrival: ({ subject }) => `打开时，视角会转向${subject}。`,
    field: '星空链接',
    copied: '已复制',
    copy: '复制链接',
    starMapNote: '想为这一刻制作带标题和纪念短句的圆形星图？',
    starMapAction: '用此刻制作纪念星图',
  },
  postcard: {
    section: '纪念图片',
    drawing: '正在绘制图片…',
    failed: '图片无法绘制。请换一种风格再试。',
    style: '风格',
    styles: { realistic: '写实', illustrated: '插画' },
    horizon: '地平线',
    horizons: { ridge: '山脊', mountains: '群山', sea: '海面', city: '城市' },
    framing: '图片构图',
    autoFraming: '智能构图',
    currentFraming: '当前视角',
    clearSkyImage: '图片使用晴朗天空（默认；不改变实时天空或分享链接）',
    clearSkyBadge: '晴空模式 · 已移除云层',
    nocturne: '夜色',
    nocturneDaylight: '夜色只适用于黄昏和夜晚：请选择日落之后的时间。',
    nocturneMethod: '小镇、树木和路灯为示意。',
    alt: ({ place }) => `${place}上空的纪念图片`,
    save: '保存图片',
    send: '发送图片',
    downloadRequested: '已请求浏览器下载 PNG，请查看下载列表或“文件”；不代表已存入相册。',
    imageOpened: '已打开 PNG，请使用浏览器或系统操作保存图片。',
    downloadError: '浏览器未能开始保存 PNG，请重试。',
    shareCompleted: '系统分享面板已结束，但不代表目标应用已经收到图片。',
    shareError: '当前无法使用系统图片分享，仍可保存 PNG。',
    devicePlace: '我所在的地方',
    illustration: '插画',
    when: ({ date, time, zone }) => `${date} · ${time} · ${zone}`,
    subject: ({ name, direction, degrees }) => `望向${name}，朝${direction} ${f.number(degrees)}°`,
    facing: ({ direction, degrees }) => `朝${direction} ${f.number(degrees)}°`,
    moon: ({ phase, illumination, up }) =>
      `月亮：${phase}，亮面 ${f.number(illumination)}%${up ? '' : '，在地平线以下'}`,
    conditions: ({ condition, cloud }) => `${condition}，云量 ${f.number(cloud)}%`,
    noWeather: '这一刻没有天气数据',
    provenance: (provenance) => {
      switch (provenance.kind) {
        case 'source':
          return {
            current: '云来自该地区的当前模型估算。',
            forecast: '云来自该地区的天气预报。',
            recent: '云来自该地区的近期天气模型。',
            historical: '云来自该地区的再分析数据。',
          }[provenance.source];
        case 'custom':
          return '天气由发送者设定，并非实测。';
        case 'clear':
          return '晴空预览：发送者去掉了云。';
        case 'none':
          return '没有天气数据：显示的是中性天空。';
      }
    },
    method: ({ illustrated }) =>
      '位置由 Astronomy Engine 计算；地平线和云的形状为示意。' +
      (illustrated ? '以插画方式绘制，月亮和行星有所放大。' : ''),
    attribution: '天气：Open-Meteo（CC BY 4.0）· 星表：HYG（CC BY-SA 4.0）',
    sentences: (parts) => parts.join(''),
  },
  moon: {
    moon: '高清真实月相',
    moonStyle: '月相',
    distance: '距观测者',
    km: '公里',
    orientation: '月相方向',
    observer: '观察者视角',
    northUp: '月球北极朝上',
    earthshine: '地球照',
    background: '月亮背景',
    transparent: '透明',
    dark: '深色',
    light: '浅色',
    resolution: 'PNG 分辨率',
    prepare: '生成 PNG',
    retry: '重试图片',
    credit: 'NASA LROC 月面地图 · 根据此刻的天空绘制',
  },
};

export default zh;
