const skirts = [
  ["pleated", "プリーツスカート"], ["aline", "Aラインスカート"],
  ["plaid", "チェック柄スカート"], ["denim", "デニムスカート"],
  ["long-skirt", "ロングスカート"], ["tulle", "チュール風スカート"], ["sport-skirt", "スポーツスカート"],
];
const skirtStyles = new Set(skirts.map(([id]) => id));
export const isAvatarSkirt = id => skirtStyles.has(id);

// This catalog also defines the values accepted by the classroom API.
export const avatarOptions = {
  hairStyle: [["classic", "標準"], ["crop", "ショート"], ["swept", "流し前髪"],
    ["bob", "ボブ"], ["pony", "ポニーテール"], ["buns", "おだんご"], ["spikes", "立ち上げ"], ["curls", "カール"],
    ["long", "ロングヘア（ストレート）"], ["twin-tails", "ツインテール"],
    ["braids", "ツイン三つ編み"], ["wolf", "ウルフカット"],
    ["side-braid", "サイド三つ編み"], ["afro", "アフロ"], ["undercut", "ツーブロック"],
    ["bald", "スキンヘッド"], ["giant-afro", "巨大アフロ"], ["mohawk", "モヒカン"],
    ["giant-mohawk", "巨大モヒカン"]],
  face: [["classic", "標準"], ["smile", "にっこり"], ["gentle", "おだやか"],
    ["confident", "きりっと"], ["bright", "ぱっちり"], ["freckles", "そばかす"]],
  outfit: [["classic", "標準"], ["hoodie", "パーカー"], ["jacket", "ジャケット"], ["overalls", "オーバーオール"],
    ["apron", "エプロン"], ["uniform", "制服"], ["sport", "スポーツウェア"], ["pilot", "フライトスーツ"],
    ["varsity", "スタジャン"], ["cardigan", "カーディガン"], ["street", "ストリートベスト"],
    ["sailor", "セーラーカラー"], ["techwear", "テックウェア"], ["festival", "和柄ジャケット"]],
  bottom: [["classic", "標準パンツ"], ["cargo", "カーゴパンツ"], ...skirts],
  accessory: [["none", "なし"], ["glasses", "メガネ"], ["cap", "キャップ"], ["beanie", "ニット帽"],
    ["helmet", "作業ヘルメット"], ["headphones", "ヘッドホン"]],
  skinTone: [["auto", "標準"], ["ivory", "アイボリー", 0xf0ceb1], ["sand", "サンド", 0xdfaa7c],
    ["honey", "ハニー", 0xc18a5b], ["bronze", "ブロンズ", 0x9c644d], ["umber", "アンバー", 0x704b3b]],
  hairColor: [["auto", "標準"], ["ink", "黒", 0x232c38], ["earth", "こげ茶", 0x48342c],
    ["chestnut", "栗色", 0x864c31], ["gold", "金色", 0xbc8647], ["silver", "銀色", 0xa9b5c9],
    ["rose", "赤紫", 0x9c4864], ["ocean", "深青", 0x296474], ["violet", "すみれ", 0x654685],
    ["peach", "ピーチ", 0xd68671], ["mint", "ミント", 0x70b5a4], ["ice-blue", "アイスブルー", 0x7e9ed0]],
};
export const avatarDesignFields = Object.keys(avatarOptions);
const requiredDesignFields = avatarDesignFields.filter(field => field !== "bottom");
export const defaultAvatarDesign = Object.freeze(Object.fromEntries(
  avatarDesignFields.map(field => [field, avatarOptions[field][0][0]])));

export function avatarDesign(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fields = Object.hasOwn(value, "bottom") ? avatarDesignFields : requiredDesignFields;
  if (Object.keys(value).length !== fields.length || !fields.every(field => Object.hasOwn(value, field) &&
      avatarOptions[field].some(([id]) => id === value[field]))) return null;
  // Standard trousers use the same saved representation as existing designs.
  const savedFields = value.bottom === defaultAvatarDesign.bottom ? requiredDesignFields : fields;
  return Object.fromEntries(savedFields.map(field => [field, value[field]]));
}

export const avatarPresets = [
  ["街の探検家", "crop", "smile", "jacket", "beanie", "honey", "earth", "#4d754f"],
  ["駅員さん", "swept", "gentle", "uniform", "cap", "sand", "ink", "#263d5c"],
  ["放課後", "curls", "bright", "hoodie", "headphones", "ivory", "violet", "#6955a4"],
  ["まちの設計士", "bob", "confident", "overalls", "helmet", "bronze", "ink", "#416b83"],
  ["喫茶店", "buns", "freckles", "apron", "glasses", "sand", "chestnut", "#a34e46"],
  ["自転車日和", "pony", "smile", "sport", "none", "ivory", "chestnut", "#357d8c"],
  ["森の案内人", "bob", "gentle", "jacket", "beanie", "bronze", "gold", "#729359"],
  ["ストリート", "spikes", "confident", "jacket", "none", "honey", "ocean", "#34394d"],
  ["スポーツ選手", "crop", "bright", "sport", "cap", "umber", "ink", "#c75a38"],
  ["空のパイロット", "swept", "smile", "pilot", "headphones", "sand", "silver", "#3b729b"],
  ["アトリエ", "bob", "freckles", "apron", "none", "ivory", "rose", "#328472"],
  ["星の観測員", "curls", "gentle", "hoodie", "glasses", "umber", "silver", "#48527c"],
  ["ミントとプリーツ", "braids", "bright", "cardigan", "none", "sand", "mint", "#4b8676", "pleated"],
  ["放課後スタジャン", "undercut", "smile", "varsity", "cap", "honey", "ink", "#9f3a55", "cargo"],
  ["夜のストリート", "wolf", "confident", "street", "headphones", "bronze", "ice-blue", "#3c4662", "cargo"],
  ["マリンコーデ", "long", "gentle", "sailor", "none", "ivory", "earth", "#365979", "aline"],
  ["テックストリート", "afro", "confident", "techwear", "headphones", "umber", "ink", "#38534e", "cargo"],
  ["お祭りコーデ", "side-braid", "smile", "festival", "none", "sand", "peach", "#86494f", "pleated"],
  ["チェックの制服", "bob", "gentle", "uniform", "glasses", "sand", "chestnut", "#424a66", "plaid"],
  ["デニムの休日", "wolf", "smile", "hoodie", "cap", "honey", "earth", "#c3794d", "denim"],
  ["ロングとニット", "long", "gentle", "cardigan", "none", "bronze", "gold", "#e6c59d", "long-skirt"],
  ["春のチュール", "buns", "bright", "cardigan", "none", "ivory", "rose", "#a679a8", "tulle"],
  ["スポーツコーデ", "pony", "confident", "sport", "headphones", "umber", "ice-blue", "#209489", "sport-skirt"],
].map(([name, hairStyle, face, outfit, accessory, skinTone, hairColor, color, bottom]) => ({
  name, color, design: { hairStyle, face, outfit, accessory, skinTone, hairColor, ...(bottom ? { bottom } : {}) },
}));
