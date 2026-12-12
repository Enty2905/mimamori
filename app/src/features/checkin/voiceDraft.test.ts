import { parseVoiceDraft } from './voiceDraft';

test('prefills only the spoken answers in Vietnamese and Japanese', () => {
  expect(parseVoiceDraft('Đêm qua mẹ ngủ chập chờn, sáng nay vẫn ăn ngon')).toEqual({sleepQuality: 'POOR', appetite: 'GOOD'});
  expect(parseVoiceDraft('昨夜はよく眠れなかった、今朝は食欲があります。')).toEqual({sleepQuality: 'POOR', appetite: 'GOOD'});
});

test('leaves denied symptoms, questions and conflicting answers for manual review', () => {
  expect(parseVoiceDraft('Hôm nay không chóng mặt, đau lưng không?')).toEqual({});
  expect(parseVoiceDraft('今日はめまいがしない。腰が痛いですか？')).toEqual({});
  expect(parseVoiceDraft('Ngủ ngon, ngủ chập chờn')).toEqual({});
});
