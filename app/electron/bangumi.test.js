const test = require('node:test');
const assert = require('node:assert/strict');
const bangumi = require('./bangumi');

test('bangumi.normalizeSubject extracts Chinese title, metadata, cover and tags cleanly', () => {
  const item = bangumi.normalizeSubject({
    id: 400602,
    name: '葬送のフリーレン',
    name_cn: '葬送的芙莉莲',
    date: '2023-09-29',
    platform: 'TV',
    eps: 28,
    total_episodes: 28,
    rating: { score: 8.54, rank: 43 },
    images: { common: 'http://lain.bgm.tv/r/400/pic/cover/l/13/c5/400602_ZI8Y9.jpg' },
    meta_tags: ['TV', '日本', '奇幻', '漫画改'],
    tags: [{ name: '治愈', count: 8000 }, { name: '公路片', count: 6000 }, { name: '2023年10月', count: 5000 }],
    summary: '魔法使芙莉莲的旅途。\r\n很治愈。'
  });
  assert.equal(item.id, 400602);
  assert.equal(item.title, '葬送的芙莉莲');
  assert.equal(item.cn, '葬送的芙莉莲');
  assert.equal(item.native, '葬送のフリーレン');
  assert.equal(item.episodes, 28);
  assert.equal(item.score, 8.5);
  assert.equal(item.rank, 43);
  assert.equal(item.cover, 'https://lain.bgm.tv/r/400/pic/cover/l/13/c5/400602_ZI8Y9.jpg');
  assert.equal(item.url, 'https://bgm.tv/subject/400602');
  assert.deepEqual(item.genres, ['奇幻', '治愈', '公路片']);
  assert.deepEqual(item.aliases, ['葬送的芙莉莲', '葬送のフリーレン']);
});

test('bangumi.normalizeCalendar maps weekday 7 to Sunday (0) and normalizes items', () => {
  const days = bangumi.normalizeCalendar([
    { weekday: { id: 1, cn: '星期一' }, items: [{ id: 1, name: 'Test A', name_cn: '测试A', air_date: '2026-10-05', rating: { score: 7.6 } }] },
    { weekday: { id: 7, cn: '星期日' }, items: [{ id: 2, name: 'Test B', name_cn: '', air_date: '2026-10-04' }] }
  ]);
  assert.equal(days.length, 2);
  assert.equal(days[0].weekday, 1);
  assert.equal(days[0].items[0].weekday, 1);
  assert.equal(days[0].items[0].title, '测试A');
  assert.equal(days[1].weekday, 0);
  assert.equal(days[1].items[0].weekday, 0);
  assert.equal(days[1].items[0].title, 'Test B');
});

test('bangumi.pickBest matches Chinese and Japanese titles accurately', () => {
  const list = [
    bangumi.normalizeSubject({ id: 1, name: 'ぼっち・ざ・ろっく！', name_cn: '孤独摇滚！' }),
    bangumi.normalizeSubject({ id: 2, name: '葬送のフリーレン', name_cn: '葬送的芙莉莲' })
  ];
  assert.equal(bangumi.pickBest(list, '葬送的芙莉莲')?.id, 2);
  assert.equal(bangumi.pickBest(list, '孤独摇滚')?.id, 1);
  assert.equal(bangumi.pickBest(list, '完全不存在的番剧'), null);
});
