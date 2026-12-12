export const fields = ['mood', 'physicalHealth', 'sleepQuality', 'appetite'] as const;
export type Field = typeof fields[number];
export type Answers = Record<Field, string>;

// Match whole clauses so a symptom inside a denial or a question cannot fill in a positive answer.
const phrases: Record<Field, Record<string, RegExp>> = {
  mood: {
    GOOD: /^(?:vui(?: vẻ)?|rất vui|気分が良い|気分がいい|楽しい)$/,
    NORMAL: /^(?:tâm trạng bình thường|気分は普通)$/,
    POOR: /^(?:buồn(?: bã)?|気分が沈む|気分が落ち込んでいる)$/,
    TIRED: /^(?:hơi mệt|疲れている)$/,
  },
  physicalHealth: {
    GOOD: /^(?:khỏe(?: mạnh)?|rất khỏe|体調が良い|元気です)$/,
    PAIN: /^(?:đau nhức|đau lưng|体が痛い|腰が痛い)$/,
    DIZZY: /^(?:chóng mặt|めまいが(?:する|します))$/,
  },
  sleepQuality: {
    GOOD: /^(?:ngủ (?:rất )?ngon|よく眠れた|ぐっすり眠れました)$/,
    POOR: /^(?:ngủ chập chờn|khó ngủ|眠りが浅かった|眠りが浅い|よく眠れなかった)$/,
    INSOMNIA: /^(?:mất ngủ|không ngủ được|眠れなかった|眠れませんでした)$/,
  },
  appetite: {
    GOOD: /^(?:ăn (?:rất )?ngon(?: miệng)?|食欲が(?:ある|あります)|おいしく食べられた)$/,
    POOR: /^(?:ăn ít|chán ăn|ăn không ngon|食欲が(?:ない|ありません))$/,
    NORMAL: /^(?:ăn bình thường|食欲は普通)$/,
  },
};

export function parseVoiceDraft(text: string): Partial<Answers> {
  const matches = new Map<Field, Set<string>>();
  const clauses = text.normalize('NFKC').toLowerCase()
    .split(/[,，、.。!！;；\n]|\s+(?:và|nhưng|còn)\s+|それから|そして/);
  for (const raw of clauses) {
    const clause = raw.trim()
      .replace(/^(?:(?:hôm nay|đêm qua|tối qua|sáng nay|tôi|tui|mẹ|bố|bà|ông|cụ|thấy|cảm thấy|vẫn)\s+)+/, '')
      .replace(/^(?:(?:昨夜|ゆうべ|昨晩|今朝|今日|きょう|私)(?:は|も)?)+/, '');
    for (const field of fields) {
      for (const [value, pattern] of Object.entries(phrases[field])) {
        if (pattern.test(clause)) {
          const found = matches.get(field) ?? new Set<string>();
          found.add(value);
          matches.set(field, found);
        }
      }
    }
  }
  const draft: Partial<Answers> = {};
  for (const [field, values] of matches) {
    if (values.size === 1) draft[field] = [...values][0];
  }
  return draft;
}
