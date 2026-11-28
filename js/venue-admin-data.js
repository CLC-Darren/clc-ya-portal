// admin-venues 拆檔：venue-admin-data → venues → groups，共用全域範圍，載入順序不能換。
// =========================================================================
// 預設 33 小組名冊與常態預設排程
// =========================================================================
const DEFAULT_OFFICIAL_GROUPS = [
  { fullName: "CA101.璟佑牧區-稏倫小組", zone: "璟佑牧區", shortName: "稏倫小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "主會堂(控台前)", slot: "night" },
  { fullName: "CA102.璟佑牧區-祐嘉小組", zone: "璟佑牧區", shortName: "祐嘉小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "主會堂(後段前)", slot: "night" },
  { fullName: "CA103.璟佑牧區-秉恩小組", zone: "璟佑牧區", shortName: "秉恩小組", time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "餐廳(區2)", slot: "afternoon" },
  { fullName: "CA104.璟佑牧區-家豪小組", zone: "璟佑牧區", shortName: "家豪小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "CA201.彥伯牧區-學洋小組", zone: "彥伯牧區", shortName: "學洋小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "餐廳(區1)", slot: "night" },
  { fullName: "CA203.彥伯牧區-政憲小組", zone: "彥伯牧區", shortName: "政憲小組", time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "餐廳(區1)", slot: "afternoon" },
  { fullName: "CA204.彥伯牧區-佳翰小組", zone: "彥伯牧區", shortName: "佳翰小組", time: "週六晚上 (20:00~22:00)", loc: "文化路副堂", venue: "會議室", slot: "night" },
  { fullName: "CA205.彥伯牧區-圻燐小組", zone: "彥伯牧區", shortName: "圻燐小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "餐廳(區2)", slot: "night" },
  { fullName: "CA301.漢威牧區-建宇小組", zone: "漢威牧區", shortName: "建宇小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "兒主(前)", slot: "night" },
  { fullName: "CA303.漢威牧區-威勛小組", zone: "漢威牧區", shortName: "威勛小組", time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "教室(前)", slot: "afternoon" },
  { fullName: "CA304.漢威牧區-忠雄小組", zone: "漢威牧區", shortName: "忠雄小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "兒主(後)", slot: "night" },
  { fullName: "CA308.漢威牧區-書豪小組", zone: "漢威牧區", shortName: "書豪小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "DC102.名君牧區-文雅小組", zone: "名君牧區", shortName: "文雅小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "交誼廳", slot: "night" },
  { fullName: "DC103.名君牧區-盈汝小組", zone: "名君牧區", shortName: "盈汝小組", time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "兒主(前)", slot: "afternoon" },
  { fullName: "DC105.名君牧區-之穎小組", zone: "名君牧區", shortName: "之穎小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "幼幼教室", slot: "night" },
  { fullName: "DC106.名君牧區-薏芳小組", zone: "名君牧區", shortName: "薏芳小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "親子室(大)", slot: "night" },
  { fullName: "DC107.名君牧區-秀華小組", zone: "名君牧區", shortName: "秀華小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "DC201.奕芬牧區-芷萍小組", zone: "奕芬牧區", shortName: "芷萍小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "DC202.奕芬牧區-沛澄小組", zone: "奕芬牧區", shortName: "沛澄小組", time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "會議室", slot: "afternoon" },
  { fullName: "DC203.奕芬牧區-家慈小組", zone: "奕芬牧區", shortName: "家慈小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "大倉庫", slot: "night" },
  { fullName: "DC204.奕芬牧區-紀如小組", zone: "奕芬牧區", shortName: "紀如小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "DC205.奕芬牧區-奕芬小組", zone: "奕芬牧區", shortName: "奕芬小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "DD201.淑珠牧區-淑珠小組", zone: "淑珠牧區", shortName: "淑珠小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "圖書室", slot: "night" },
  { fullName: "DD202.淑珠牧區-鄭瑜小組", zone: "淑珠牧區", shortName: "鄭瑜小組", time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "幼幼教室", slot: "afternoon" },
  { fullName: "DD203.淑珠牧區-薏翎小組", zone: "淑珠牧區", shortName: "薏翎小組", time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "圖書室", slot: "afternoon" },
  { fullName: "DE102.欣芳牧區-宜君小組", zone: "欣芳牧區", shortName: "宜君小組", time: "週六晚上 (20:00~22:00)", loc: "文化路副堂", venue: "教室(前)", slot: "night" },
  { fullName: "DE103.欣芳牧區-宇新小組", zone: "欣芳牧區", shortName: "宇新小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" },
  { fullName: "DE104.欣芳牧區-莛雅小組", zone: "欣芳牧區", shortName: "莛雅小組", time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "小組長辦公室", slot: "afternoon" },
  { fullName: "DE105.欣芳牧區-婉萱小組", zone: "欣芳牧區", shortName: "婉萱小組", time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "交誼廳", slot: "afternoon" },
  { fullName: "DE106.欣芳牧區-霈縈小組", zone: "欣芳牧區", shortName: "霈縈小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "小組長辦公室", slot: "night" },
  { fullName: "DE201.莛喻牧區-雅慧小組", zone: "莛喻牧區", shortName: "雅慧小組", time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "沙發(靠窗)", slot: "afternoon" },
  { fullName: "DE202.莛喻牧區-雅惠小組", zone: "莛喻牧區", shortName: "雅惠小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "講員休息室", slot: "night" },
  { fullName: "DE204.莛喻牧區-才瑋小組", zone: "莛喻牧區", shortName: "才瑋小組", time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "親子室(小)", slot: "night" }
];

let currentGroupsList = [];

// =========================================================================
// 空間管理資料與邏輯
// =========================================================================
function normalizeVenueItem(v) {
  if (!v) return v;
  let name = (v.name || "").trim();

  if (name.includes("主堂") || name.includes("主會堂")) {
    v.sharedGroup = "main_hall";
    if (name.includes("控") || name.includes("音控")) v.name = "主會堂(控台前)";
    else if (name.includes("講員")) v.name = "主會堂(講員前)";
    else if (name.includes("前門") && !name.includes("側門") && !name.includes("旁")) v.name = "主會堂(靠前門)";
    else if (name.includes("側門") || name.includes("門旁") || name.includes("旁邊")) v.name = "主會堂(側門旁)";
    else if (name.includes("舞台")) v.name = "主會堂(舞台上)";
    else if (name.includes("後段前")) v.name = "主會堂(後段前)";
    else if (name.includes("後門") || name.includes("後靠門") || name.includes("後段靠後門")) v.name = "主會堂(靠後門)";
    else v.name = "主會堂(控台前)";
  } else if (name.includes("兒主")) {
    v.sharedGroup = "children_room";
    if (name.includes("前")) v.name = "兒主(前)";
    else if (name.includes("後")) v.name = "兒主(後)";
  } else if (name.includes("餐廳")) {
    v.sharedGroup = "cafeteria";
    if (name.includes("1") || name.includes("一") || name.includes("區1")) v.name = "餐廳(區1)";
    else if (name.includes("2") || name.includes("二") || name.includes("區2")) v.name = "餐廳(區2)";
  } else if (name.includes("沙發")) {
    v.sharedGroup = "sofa_zone";
    if (name.includes("窗")) v.name = "沙發(靠窗)";
    else if (name.includes("內")) v.name = "沙發(內側)";
  } else if (name.includes("教室") && !name.includes("幼幼")) {
    v.sharedGroup = "annex_classroom";
    if (name.includes("前")) v.name = "教室(前)";
    else if (name.includes("後")) v.name = "教室(後)";
  } else {
    delete v.sharedGroup;
  }
  return v;
}

const OFFICIAL_SHEET_DEFAULTS = {
  venues_church_night: [
    { name: "幼幼教室", defaultGroup: "之穎小組", clean: "1. 幼幼教室打掃\n2. 幼幼教室旁後方女廁清潔" },
    { name: "圖書室", defaultGroup: "淑珠小組", clean: "1. 圖書室打掃\n2. 兒主前洗手台清潔" },
    { name: "親子室(大)", defaultGroup: "薏芳小組", clean: "1. 親子室(大)打掃\n2. 椅子靠電視機對齊" },
    { name: "親子室(小)", defaultGroup: "才瑋小組", clean: "1. 親子室(小)打掃\n2. 大門樓梯，掃+拖" },
    { name: "講員休息室", defaultGroup: "雅惠小組", clean: "1. 講員休息室打掃\n2. 茶水間整理(垃圾清空)" },
    { name: "交誼廳", defaultGroup: "文雅小組", clean: "1. 交誼廳打掃\n2. 桌椅位置復原" },
    { name: "兒主(前)", defaultGroup: "建宇小組", clean: "1. 兒主教室打掃\n2. 排兒主教室椅子", sharedGroup: "children_room" },
    { name: "兒主(後)", defaultGroup: "忠雄小組", clean: "1. 兒主教室打掃\n2. 男廁清潔\n*倒垃圾至B5", sharedGroup: "children_room" },
    { name: "小組長辦公室", defaultGroup: "霈縈小組", clean: "小組長辦公室打掃、大廳掃拖" },
    { name: "主會堂(控台前)", defaultGroup: "稏倫小組", clean: "排主會堂椅子(前半段+打掃)", sharedGroup: "main_hall" },
    { name: "主會堂(講員前)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
    { name: "主會堂(靠前門)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
    { name: "主會堂(側門旁)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
    { name: "主會堂(舞台上)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
    { name: "主會堂(後段前)", defaultGroup: "祐嘉小組", clean: "排主會堂椅子(後半段+打掃)\n餐廳旁男廁清潔", sharedGroup: "main_hall" },
    { name: "主會堂(靠後門)", defaultGroup: "", clean: "排主會堂椅子(後半段)", sharedGroup: "main_hall" },
    { name: "大倉庫", defaultGroup: "家慈小組", clean: "桌椅打掃恢復，桌面地面清潔" },
    { name: "餐廳(區1)", defaultGroup: "學洋小組", clean: "餐廳打掃、廚房垃圾清空", sharedGroup: "cafeteria" },
    { name: "餐廳(區2)", defaultGroup: "圻燐小組", clean: "餐廳打搞、廚房垃圾清空", sharedGroup: "cafeteria" }
  ],
  venues_annex_night: [
    { name: "沙發(靠窗)", defaultGroup: "", clean: "桌椅打掃歸位，禁止食物", sharedGroup: "sofa_zone" },
    { name: "沙發(內側)", defaultGroup: "", clean: "桌椅打掃歸位，禁止食物", sharedGroup: "sofa_zone" },
    { name: "教室(前)", defaultGroup: "宜君小組", clean: "桌椅打掃歸位，垃圾帶走", sharedGroup: "annex_classroom" },
    { name: "教室(後)", defaultGroup: "宜君小組", clean: "桌椅打掃歸位，垃圾帶走", sharedGroup: "annex_classroom" },
    { name: "交誼廳", defaultGroup: "", clean: "桌椅打掃歸位，垃圾帶走" },
    { name: "會議室", defaultGroup: "佳翰小組", clean: "桌椅歸位，男廁清潔\n*倒垃圾至B1" },
    { name: "圓弧區", defaultGroup: "", clean: "桌椅打掃歸位，垃圾帶走" }
  ],
  venues_church_afternoon: [
    { name: "幼幼教室", defaultGroup: "鄭瑜小組", clean: "幼幼教室打掃、恢復" },
    { name: "圖書室", defaultGroup: "薏翎小組", clean: "圖書室打掃、恢復" },
    { name: "兒主(前)", defaultGroup: "盈汝小組", clean: "兒主教室打掃、恢復", sharedGroup: "children_room" },
    { name: "兒主(後)", defaultGroup: "珮玲小組", clean: "兒主教室打掃、恢復", sharedGroup: "children_room" },
    { name: "辦公室", defaultGroup: "莛雅小組", clean: "小組長辦公室打掃、恢復" },
    { name: "餐廳(區1)", defaultGroup: "政憲小組", clean: "餐廳打掃，垃圾清空", sharedGroup: "cafeteria" },
    { name: "餐廳(區2)", defaultGroup: "秉恩小組", clean: "餐廳打掃，垃圾清空", sharedGroup: "cafeteria" }
  ],
  venues_annex_afternoon: [
    { name: "沙發(靠窗)", defaultGroup: "雅慧小組", clean: "桌椅打掃歸位，女廁清潔", sharedGroup: "sofa_zone" },
    { name: "沙發(內側)", defaultGroup: "雅慧小組", clean: "桌椅打掃歸位，女廁清潔", sharedGroup: "sofa_zone" },
    { name: "教室(前)", defaultGroup: "威勛小組", clean: "桌椅打掃歸位，垃圾帶走", sharedGroup: "annex_classroom" },
    { name: "教室(後)", defaultGroup: "威勛小組", clean: "桌椅打掃歸位，垃圾帶走", sharedGroup: "annex_classroom" },
    { name: "交誼廳", defaultGroup: "婉萱小組", clean: "桌椅打掃歸位，垃圾帶走" },
    { name: "會議室", defaultGroup: "沛澄小組", clean: "桌椅打掃歸位，垃圾帶走" },
    { name: "圓弧區", defaultGroup: "", clean: "桌椅打掃歸位，垃圾帶走" },
    { name: "電梯大廳", defaultGroup: "", clean: "桌椅打掃歸位，垃圾帶走" }
  ]
};

let activeTimeSlot = 'night';
let activeLocation = 'church';
let currentList = [];
