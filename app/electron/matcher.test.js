const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const foldHan = require('../han');
const episodes = require('../episodes');
const titles = require('../library');
const feedHealth = require('../rss');

// ============================================================================
// 1. Real-world release parsing (50+ fansub / scene / raw / local naming styles)
// ============================================================================
test('parseRelease handles 50+ real-world fansub, scene, dual-counter, revision, and folder styles', () => {
  const cases = [
    // Standard fansub brackets & dashes
    ['[LoliHouse] 葬送的芙莉莲 / Sousou no Frieren - 01 [WebRip 1080p HEVC-10bit AAC][简繁内封字幕].mkv', 'episode', 1, 1],
    ['[LoliHouse] 葬送的芙莉莲 / Sousou no Frieren - 28 [WebRip 1080p HEVC-10bit AAC][END].mkv', 'episode', 28, 1],
    ['[SweetSub][冰之城墙][Koori no Jouheki][25][1080P][简日双语].mkv', 'episode', 25, 1],
    ['[ANi] 彈珠汽水瓶裡的千歲同學 - 14 [1080P][Baha][WEB-DL][AAC AVC][CHT].mp4', 'episode', 14, 1],
    ['[BeanSub][Kusuriya no Hitorigoto S3][11_59][CHS][1080P].mp4', 'episode', 11, 1],
    ['[FLsnow][Star-Detective_Precure][44][CHS][1080p].mp4', 'episode', 44, 1],
    ['【FSD粉羽社】名侦探光之美少女[42][v2].mp4', 'episode', 42, 2],
    ['[Sakurato] 胆大党 / Dandadan [12v2][AVC-8bit 1080p AAC][CHS].mp4', 'episode', 12, 2],
    ['[Lilith-Raws] 胆大党 / Dandadan - 07 [Baha][WEB-DL][1080p][AVC AAC][CHT][MKV].mkv', 'episode', 7, 1],
    ['[SubsPlease] Sousou no Frieren - 15 (1080p) [A1B2C3D4].mkv', 'episode', 15, 1],
    ['[Erai-raws] Kusuriya no Hitorigoto 2nd Season - 09 [1080p][Multiple Subtitle].mkv', 'episode', 9, 1],
    ['[KitaujiSub] 响け！ユーフォニアム3 [13][WebRip][HEVC_AAC][CHS_JP].mp4', 'episode', 13, 1],
    ['[Nekomoe kissaten][Oshi no Ko][04][1080p][JPSC].mp4', 'episode', 4, 1],
    ['[Prejudice-Studio] 乱世千金倪亚·利斯顿转生为娇弱千金的弑神武人华丽无双录 Kyouran Reijou Nia Liston - 12 [B-Intl WEB-DL 1080P].mkv', 'episode', 12, 1],
    ['[桜都字幕组][2026年4月新番][某番剧][05][1080p][简繁内封].mkv', 'episode', 5, 1],
    ['[喵萌奶茶屋][10月新番][某番剧][08][1080p][繁日双语].mp4', 'episode', 8, 1],
    ['[幻樱字幕组][某番剧][09][BIG5_MP4][1280X720].mp4', 'episode', 9, 1],
    ['[漫猫字幕组][某番剧][10][720P][MP4][简繁外挂].mp4', 'episode', 10, 1],
    ['[诸神字幕组][某番剧][11][简日双语字幕][720P][MP4].mp4', 'episode', 11, 1],
    ['[澄空学园][某番剧][06][1080p][GB].mp4', 'episode', 6, 1],
    ['[千夏字幕组][某番剧][03][1080p][繁日内嵌].mp4', 'episode', 3, 1],
    // No release group ([Title][Ep] forms)
    ['[冰之城墙][25][1080P].mkv', 'episode', 25, 1],
    ['[药屋少女的呢喃][11_59][1080p].mp4', 'episode', 11, 1],
    ['[葬送的芙莉莲][04 (32)][1080p].mkv', 'episode', 4, 1],
    ['[葬送的芙莉莲][第05话][1080p].mkv', 'episode', 5, 1],
    ['[葬送的芙莉莲][05v2][1080p].mkv', 'episode', 5, 2],
    // Scene SxxExx & NxNN & dual absolute counters
    ['The.Ramparts.of.Ice.S02E11.Weekend.1080p.mkv', 'episode', 11, 1],
    ['Cyberpunk.Edgerunners.S02E03.021.1080p.mkv', 'episode', 3, 1],
    ['[smzase] Kyouran Reijou Nia Liston - S01E10 - [CHS].mp4', 'episode', 10, 1],
    ['Sousou.no.Frieren.S01E28.1080p.WEB-DL.mkv', 'episode', 28, 1],
    ['Frieren 2x05 [1080p].mkv', 'episode', 5, 1],
    ['[Ember] Example S02E08 [1080p HEVC].mkv', 'episode', 8, 1],
    ['[Judas] Example - S03E02 [1080p][HEVC x265 10bit].mkv', 'episode', 2, 1],
    // Multi-tech-block before episode number
    ['[LoliHouse][葬送的芙莉莲][WebRip][1080p][05].mkv', 'episode', 5, 1],
    ['[Group][某番剧][1080p][HEVC][10bit][07].mkv', 'episode', 7, 1],
    // Chinese / Japanese counters & END/Fin suffixes
    ['[Group] 某番剧 第05話 [1080p].mkv', 'episode', 5, 1],
    ['[Group] 某番剧 第 12 集 [1080p].mkv', 'episode', 12, 1],
    ['[Group] 某番剧 第2季 第12话 [1080p].mkv', 'episode', 12, 1],
    ['[Group] 某番剧 第 2 季 - 12 [1080p].mkv', 'episode', 12, 1],
    ['[Group] 某番剧 第 2 部分 - 03 [1080p].mkv', 'episode', 3, 1],
    ['[Group] 某番剧 【05】[1080p].mkv', 'episode', 5, 1],
    ['[Group] 某番剧 [12完][1080p].mkv', 'episode', 12, 1],
    ['[Group] 某番剧 [12END][1080p].mkv', 'episode', 12, 1],
    ['[Group] 某番剧 [12Fin][1080p].mkv', 'episode', 12, 1],
    ['[Group] 某番剧 EP05 [1080p].mkv', 'episode', 5, 1],
    ['[Group] 某番剧 Ep.05 [1080p].mkv', 'episode', 5, 1],
    ['[Group] 某番剧 #05 [1080p].mkv', 'episode', 5, 1],
    ['[Group] 某番剧 05話 [1080p].mkv', 'episode', 5, 1],
    // Revisions (v2, v3, 修正版, REPACK)
    ['[Group] 某番剧 - 05v3 [1080p].mkv', 'episode', 5, 3],
    ['[Group] 某番剧 [05][修正版][1080p].mkv', 'episode', 5, 2],
    ['[Group] 某番剧 - 05 [1080p][REPACK].mkv', 'episode', 5, 2],
    // Numbers inside anime titles (MUST NOT false-positive as pack or wrong ep!)
    ['[LoliHouse] 赛博朋克 边缘行者2 - 03 [1080p].mkv', 'episode', 3, 1],
    ['[LoliHouse] Cyberpunk Edgerunners S02 - 03 [1080p].mkv', 'episode', 3, 1],
    ['[LoliHouse] 灵能百分百 100 - 05 [1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] 86 - Eighty Six - 05 [1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] 2.5次元的诱惑 - 05 [1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] Steins;Gate 0 - 12 [1080p].mkv', 'episode', 12, 1],
    ['[LoliHouse] Frieren 2 - 05 [1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] 某番剧 Part 2 - 05 [1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] 某番剧 - 05 [2026-04-12][1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] 某番剧 - 05 [1080p][H.264][8-10bit].mkv', 'episode', 5, 1],
    // Titles containing words that look like special markers
    ['[LoliHouse] Fate/Extra Last Encore - 05 [1080p].mkv', 'episode', 5, 1],
    ['[LoliHouse] 某番剧 - 05 [1080p][附OP/ED歌词].mkv', 'episode', 5, 1],
    ['[Group] Ed, Edd n Eddy - 05 [1080p].mkv', 'episode', 5, 1]
  ];
  assert(cases.length >= 60);
  for (const [input, kind, ep, version] of cases) {
    const r = episodes.parseRelease(input);
    assert.equal(r.kind, kind, `kind mismatch for: ${input} -> ${JSON.stringify(r)}`);
    assert.equal(r.ep, ep, `ep mismatch for: ${input} -> ${JSON.stringify(r)}`);
    assert.equal(r.version, version, `version mismatch for: ${input} -> ${JSON.stringify(r)}`);
  }

  // Dual counter & explicitSeason checks
  const bean = episodes.parseRelease('[BeanSub][Kusuriya no Hitorigoto S3][11_59][CHS][1080P].mp4');
  assert.equal(bean.ep, 11);
  assert.equal(bean.absolute, 59);
  assert.equal(bean.explicitSeason, false);

  const paren = episodes.parseRelease('[乙] 例子 [04 (52)][1080p].mkv');
  assert.equal(paren.ep, 4);
  assert.equal(paren.absolute, 52);

  const s02e03 = episodes.parseRelease('Cyberpunk.Edgerunners.S02E03.021.1080p.mkv');
  assert.equal(s02e03.ep, 3);
  assert.equal(s02e03.absolute, 21);
  assert.equal(s02e03.explicitSeason, true);

  // Multi-tech-block prefix cleanup
  const multiTech = episodes.parseRelease('[LoliHouse][葬送的芙莉莲][WebRip][1080p][05].mkv');
  assert.equal(multiTech.series, '葬送的芙莉莲');

  // Folder fallback for bare episode filenames & multi-version (TV版/无修版) folders
  const folder1 = episodes.fileRelease('D:\\Anime\\葬送的芙莉莲\\Season 2\\05.mkv');
  assert.equal(folder1.series, '葬送的芙莉莲 Season 2');
  assert.equal(folder1.ep, 5);

  const folder2 = episodes.fileRelease('D:\\Anime\\冰之城墙\\第2期\\S02E03.mkv');
  assert.equal(folder2.series, '冰之城墙 S02');
  assert.equal(folder2.ep, 3);

  const stuTask = { id: 'stu', title: '脑洞学生会', media: { total: 12 } };
  const stuResolver = episodes.resolver(titles, [stuTask]);
  const multiVerFolder = '[TV版&无修版] 学生会也有洞!  - EP12 END [简 ／ 繁] (1080p H.264 AAC SRTx2) {生徒会にも穴はある！ | 脑洞学生会 | Even the Student Council Has Its Holes!}';
  for (const relPath of [
    multiVerFolder + '\\TV版.mkv',
    multiVerFolder + '\\无修版.mkv',
    multiVerFolder + '\\[TV版] EP12.mkv',
    multiVerFolder + '\\[无修版] 12.mkv',
    multiVerFolder + '\\TV版\\12.mkv',
    multiVerFolder + '\\无修版\\EP12.mkv',
    multiVerFolder + '\\[UnknownTitle] CompletelyDifferentRomaji - 12 [1080p].mkv',
    multiVerFolder + '\\【10月】学生会也有洞！ 12（完结）【TV放送版】.mp4',
    multiVerFolder + '\\【10月】学生会也有洞！ 12（完结）【限制解除版】.mp4',
    'Even the Student Council Has Its Holes! - EP12 END [1080p].mkv',
    '学生会也有洞! 无修版 - EP12 END [简].mkv',
    '学生会也有洞! TV版 - EP12 END [简].mkv',
    '[Group] 生徒会にも穴はある！ - EP12 END [简].mkv'
  ]) {
    const out = stuResolver.resolve(episodes.fileRelease(relPath));
    assert.equal(out.task, stuTask, 'Failed to match: ' + relPath);
    assert.equal(out.ep, 12, 'Wrong ep for: ' + relPath);
  }
});

// ============================================================================
// 2. Pack / Batch & Special / OVA / SP detection boundaries (30+ cases)
// ============================================================================
test('parseRelease accurately separates packs/batches and specials/OVAs from regular episodes', () => {
  const packs = [
    '[VCB-Studio] 葬送的芙莉莲 [01-28][Ma10p_1080p]',
    '[LoliHouse] 某番剧 [01-12 合集][WebRip 1080p]',
    '[Group] 某番剧 [13-24 Fin][1080p]',
    '[Group] 某番剧 [01-13END][1080p]',
    '[Group] 某番剧 第01-12话 [1080p]',
    '[Group] 某番剧 第1~12集 [1080p]',
    '[Group] 某番剧 01~12 [1080p]',
    '[Group] 某番剧 01-12 [1080p]',
    '[Group] 某番剧 [01+02][1080p]',
    '[Group] 某番剧 01&02 [1080p]',
    '[Group] 某番剧 S01E01-E12 [1080p]',
    '[Group] 某番剧 S01E01E02 [1080p]',
    '[Group] 某番剧 S01-S02 [1080p]',
    '[Group] 某番剧 全12话 [1080p]',
    '[Group] 某番剧 全集 [1080p]',
    '[Group] 某番剧 全季合辑 [1080p]',
    '[SubsPlease] Example (01-12) (1080p) [Batch]',
    '[Judas] Example - Complete Series [1080p]',
    '例子 [12] 合集'
  ];
  for (const title of packs) {
    const r = episodes.parseRelease(title);
    assert.equal(r.kind, 'pack', `expected pack for: ${title} -> ${JSON.stringify(r)}`);
    assert.equal(episodes.number(title), 0);
  }

  const specials = [
    '[Group] 某番剧 - OVA 01 [1080p].mkv',
    '[Group] 某番剧 [OAD][1080p].mkv',
    '[Group] 某番剧 - SP01 [1080p].mkv',
    '[Group] 某番剧 [SP][1080p].mkv',
    '[Group] 某番剧 [NCOP1][1080p].mkv',
    '[Group] 某番剧 [NCED2][1080p].mkv',
    '[Group] 某番剧 [OP1][1080p].mkv',
    '[Group] 某番剧 [ED][1080p].mkv',
    '[Group] 某番剧 [PV2][1080p].mkv',
    '[Group] 某番剧 [Extra 01][1080p].mkv',
    '[Group] 某番剧 [特别篇][1080p].mkv',
    '[Group] 某番剧 [总集篇][1080p].mkv',
    '[Group] 某番剧 [番外][1080p].mkv',
    '[Group] 某番剧 [映像特典][1080p].mkv',
    '[Group] 某番剧 剧场版 [1080p].mkv',
    '[Group] 某番剧 - Movie [1080p].mkv',
    '[Group] 某番剧 S00E01 [1080p].mkv',
    '[ANi] 彈珠汽水瓶裡的千歲同學 - 13.5 [1080P].mp4',
    '[Group] Fate stay night - 00 [1080p].mkv'
  ];
  for (const title of specials) {
    const r = episodes.parseRelease(title);
    assert.equal(r.kind, 'special', `expected special for: ${title} -> ${JSON.stringify(r)}`);
    assert.equal(episodes.number(title), 0);
  }

  // Pattern 4 must not confuse "Part 2 [1080p]" or "Season 2 [1080p]" with episode 2
  assert.equal(episodes.parseRelease('[Group] 某番剧 Part 2 [1080p]').kind, 'unknown');
  assert.equal(episodes.parseRelease('[Group] 某番剧 Season 2 [1080p]').kind, 'unknown');
});

// ============================================================================
// 3. Traditional/Simplified/Japanese Shinjitai folding & multi-language titles
// ============================================================================
test('han.js folding and titles.parse normalize CJK, Shinjitai, diacritics, seasons, and parts', () => {
  // No GBK '?' corruption on U+9FA6..U+9FFF
  assert.equal(foldHan('龦鿿'), '龦鿿');
  assert.equal(foldHan('彈珠汽水瓶裡的千歲同學'), '弹珠汽水瓶里的千岁同学');
  assert.equal(foldHan('學生會也有洞'), '学生会也有洞');
  assert.equal(foldHan('氷の城壁'), '冰の城壁');
  assert.equal(foldHan('薬屋のひとりごと'), '药屋のひとりごと');
  assert.equal(foldHan('呪術廻戦'), '咒术廻战');
  assert.equal(foldHan('凶乱令嬢'), '凶乱令娘');

  // Season & part parsing variants
  const seasonCases = [
    ['冰之城墙 第2期', 2, 0],
    ['冰之城墙 第二季', 2, 0],
    ['冰之城墙 第两季', 2, 0],
    ['冰之城墙 第兩季', 2, 0],
    ['冰之城墙 2期', 2, 0],
    ['薬屋のひとりごと 2期', 2, 0],
    ['The Ramparts of Ice S02', 2, 0],
    ['Kusuriya no Hitorigoto 2nd Season', 2, 0],
    ['Overlord Season IV', 4, 0],
    ['Mushoku Tensei 第II期', 2, 0],
    ['弹珠汽水瓶里的千岁同学 Part.2', 0, 2],
    ['弹珠汽水瓶里的千岁同学 第2部分', 0, 2],
    ['弹珠汽水瓶里的千岁同学 2nd Cour', 0, 2],
    ['弹珠汽水瓶里的千岁同学 Part II', 0, 2],
    ['Re:Zero 第3季 第2クール', 3, 2],
    ["Hunter's 2", 0, 0] // possessive "'s 2" must NOT become Season 2
  ];
  for (const [input, expSeason, expPart] of seasonCases) {
    const p = titles.parse(input);
    assert.equal(p.season, expSeason, `season mismatch for: ${input} -> ${JSON.stringify(p)}`);
    assert.equal(p.part, expPart, `part mismatch for: ${input} -> ${JSON.stringify(p)}`);
  }

  // Base-level aliases preserve season/part dynamically without per-season hardcoding
  assert.equal(titles.canonical('The Ramparts of Ice S02'), titles.canonical('冰之城墙 第2期'));
  assert.equal(titles.canonical('The Ramparts of Ice S03'), titles.canonical('冰之城墙 第3期'));
  assert.notEqual(titles.canonical('The Ramparts of Ice'), titles.canonical('冰之城墙 第2期'));
  assert.equal(titles.canonical('Kusuriya no Hitorigoto S3'), titles.canonical('药屋少女的呢喃 第三季'));
  assert.equal(titles.canonical('Kusuriya no Hitorigoto S2'), titles.canonical('药屋少女的呢喃 第2期'));
  assert.equal(titles.canonical('彈珠汽水瓶裡的千歲同學 Part 2'), titles.canonical('弹珠汽水瓶里的千岁同学 第2部分'));
  assert.notEqual(titles.canonical('彈珠汽水瓶裡的千歲同學'), titles.canonical('弹珠汽水瓶里的千岁同学 Part.2'));
  assert.equal(titles.canonical('Cyberpunk Edgerunners S02'), titles.canonical('赛博朋克 边缘行者2'));
});

// ============================================================================
// 4. Unified Index Matching, Bilingual/Parenthesis Segments & Collision Safety
// ============================================================================
test('titles.index handles bilingual/parenthesis/fullwidth segments, season isolation, and collisions', () => {
  const tFrieren1 = { id: 'fr1', title: '葬送的芙莉莲', media: { jp: '葬送のフリーレン', aliases: ['Sousou no Frieren', 'Frieren: Beyond Journey’s End'], total: 28 } };
  const tFrieren2 = { id: 'fr2', title: '葬送的芙莉莲 第2季', media: { jp: '葬送のフリーレン 第2期', aliases: ['Sousou no Frieren S2'], total: 12 } };
  const tIce1 = { id: 'ice1', title: '冰之城墙', media: { total: 24 } };
  const tIce2 = { id: 'ice2', title: '冰之城墙 第2期', media: { total: 12 } };
  const tDupA = { id: 'dupA', title: '同名测试番', media: {} };
  const tDupB = { id: 'dupB', title: '同名測試番', media: {} };

  const idx = titles.index([tFrieren1, tFrieren2, tIce1, tIce2, tDupA, tDupB]);

  // Parentheses, fullwidth slash, Latin-to-Kana splits
  assert.equal(idx.match('葬送的芙莉莲 (Sousou no Frieren)').task, tFrieren1);
  assert.equal(idx.match('葬送的芙莉莲（Sousou no Frieren）').task, tFrieren1);
  assert.equal(idx.match('葬送的芙莉莲 ／ Sousou no Frieren').task, tFrieren1);
  assert.equal(idx.match('Sousou no Frieren 葬送のフリーレン').task, tFrieren1);
  assert.equal(idx.match('葬送的芙莉莲 第2季 / Sousou no Frieren S2').task, tFrieren2);

  // Bilingual unmarked title MUST NOT let Season 2 beat Season 1
  assert.equal(idx.match('[冰之城墙][Koori no Jouheki]').task, tIce1);
  assert.equal(idx.match('[冰之城墙][The Ramparts of Ice S02]').task, tIce2);

  // Tied name collision rejects auto-match instead of picking list order arbitrarily
  const tied = idx.match('同名测试番');
  assert.equal(tied.task, null);
  assert.equal(tied.reason, '同名冲突');

  // Unmarked sequel when only Season 2 is in library -> low-confidence review with candidate
  const onlyS2 = titles.index([tIce2]).match('[冰之城墙][Koori no Jouheki]');
  assert.equal(onlyS2.task, null);
  assert.equal(onlyS2.candidate, tIce2);
  assert.equal(onlyS2.reason, '季别待确认');
});

// ============================================================================
// 5. Resolver: Continuous Numbering Overflow, Explicit SxxExx & Binding Memory
// ============================================================================
test('episodes.resolver handles continuous numbering, sequel overflow, explicit SxxExx, and binding memory', () => {
  const s1 = { id: 'chi1', title: '弹珠汽水瓶里的千岁同学', media: { total: 13 } };
  const s2 = { id: 'chi2', title: '弹珠汽水瓶里的千岁同学 Part.2', media: { total: 13 } };
  const ice1 = { id: 'ice1', title: '冰之城墙', media: { total: 24 } };
  const ice2 = { id: 'ice2', title: '冰之城墙 第2期', media: { total: 12 } };
  const tasks = [s1, s2, ice1, ice2];

  const r = episodes.resolver(titles, tasks);

  // Case A: Both Part 1 (13) and Part 2 (13) tracked -> ep 14 automatically routes to Part 2 ep 1 without any hardcode!
  const chi14 = r.resolve(episodes.parseRelease('[ANi] 彈珠汽水瓶裡的千歲同學 - 14 [1080P].mp4'));
  assert.equal(chi14.task, s2);
  assert.equal(chi14.ep, 1);
  assert.equal(chi14.offset, 13);
  assert.equal(chi14.reason, '连续编号');

  // Case B: ep 12 stays in Part 1
  const chi12 = r.resolve(episodes.parseRelease('[ANi] 彈珠汽水瓶裡的千歲同學 - 12 [1080P].mp4'));
  assert.equal(chi12.task, s1);
  assert.equal(chi12.ep, 12);
  assert.equal(chi12.offset, 0);

  // Case C: Ice Wall ep 25 with both S1 (24) & S2 (12) -> auto-routes to S2 ep 1!
  const ice25 = r.resolve(episodes.parseRelease('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P][简日双语].mkv'));
  assert.equal(ice25.task, ice2);
  assert.equal(ice25.ep, 1);
  assert.equal(ice25.offset, 24);
  assert.equal(ice25.reason, '连续编号');

  // Case D: Ice Wall S2 RSS context receiving unmarked continuous ep 25 -> routes to S2 ep 1 (not rejected as 番剧不符!)
  const ice25Rss = r.resolve(episodes.parseRelease('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P][简日双语]'), ice2);
  assert.equal(ice25Rss.task, ice2);
  assert.equal(ice25Rss.ep, 1);
  assert.equal(ice25Rss.offset, 24);

  // Case E: Ice Wall S2 RSS context receiving unmarked reset ep 01 -> routes to S2 ep 1
  const ice01Rss = r.resolve(episodes.parseRelease('[OtherSub][冰之城墙][01][1080P]'), ice2);
  assert.equal(ice01Rss.task, ice2);
  assert.equal(ice01Rss.ep, 1);
  assert.equal(ice01Rss.offset, 0);

  // Case F: Ice Wall S2 RSS context receiving explicit S01E05 -> rejected as 季别冲突!
  const iceS1InS2 = r.resolve(episodes.parseRelease('[Group] The Ramparts of Ice S01E05 [1080p]'), ice2);
  assert.equal(iceS1InS2.task, null);
  assert.equal(iceS1InS2.review, true);
  assert.equal(iceS1InS2.reason, '季别冲突');

  // Case G: Explicit S02E13 MUST NOT be shifted by another group's continuous offset even without release.name!
  const ice2Long = { id: 'ice2', title: '冰之城墙 第2期', media: { total: 24 } };
  const bindings = new Map([['[冰之城墙][Koori no Jouheki]', { id: 'ice2', offset: 12 }]]);
  const rBound = episodes.resolver(titles, [ice2Long], bindings);
  const s02e13 = rBound.resolve(episodes.parseRelease('The.Ramparts.of.Ice.S02E13.1080p.mkv'));
  assert.equal(s02e13.task, ice2Long);
  assert.equal(s02e13.ep, 13);
  assert.equal(s02e13.offset, 0);

  // Case H: Only S2 in library with no binding -> flagged for confirmation with candidate, then remembered once bound!
  const rOnlyS2 = episodes.resolver(titles, [ice2]);
  const unconfirmed = rOnlyS2.resolve(episodes.parseRelease('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P].mkv'));
  assert.equal(unconfirmed.task, null);
  assert.equal(unconfirmed.review, true);
  assert.equal(unconfirmed.candidate, ice2);

  const rAfterBind = episodes.resolver(titles, [ice2], new Map([['[冰之城墙][Koori no Jouheki]', { id: 'ice2', offset: 24 }]]));
  const confirmed = rAfterBind.resolve(episodes.parseRelease('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P].mkv'));
  assert.equal(confirmed.task, ice2);
  assert.equal(confirmed.ep, 1);
  assert.equal(confirmed.offset, 24);

  // Case I: Explicit manual offset 0 overrides inferred continuous offset
  const rZero = episodes.resolver(titles, [s1, s2], new Map([['彈珠汽水瓶裡的千歲同學', { id: 'chi2', offset: 0 }]]));
  const resZero = rZero.resolve(episodes.parseRelease('[ANi] 彈珠汽水瓶裡的千歲同學 - 02 [1080P].mp4'));
  assert.equal(resZero.task, s2);
  assert.equal(resZero.ep, 2);
  assert.equal(resZero.offset, 0);
});

// ============================================================================
// 6. 《冰之城墙》第 25 话 Regression: resourceStatus, hashEpisodes & feedHealth
// ============================================================================
test('resourceStatus and hashEpisodes eliminate Ice Wall ep 25 false "本地已有其他版本" and directory hash collisions', () => {
  const hEp25 = '1'.repeat(40);
  const hAlt = '2'.repeat(40);
  const hPack = '3'.repeat(40);
  const hDoneInQb = '4'.repeat(40);
  const hActiveQb = '5'.repeat(40);

  // Multi-file directory torrent shares one hash across ep 1..3 -> hashEpisodes maps it to 0, not 3!
  const epsMap = new Map([
    [1, [{ hash: hPack }]],
    [2, [{ hash: hPack }]],
    [3, [{ hash: hPack }]],
    [25, [{ hash: hEp25 }]]
  ]);
  const hashMap = episodes.hashEpisodes(epsMap);
  assert.equal(hashMap.get(hPack), 0);
  assert.equal(hashMap.get(hEp25), 25);

  const baseState = {
    g: { t: { id: 'ice2' }, eps: new Map([[25, [{ hash: hEp25 }]]]), order: [25], published: 25 },
    done: 24,
    aired: 25,
    local: new Map([[hEp25, 25]]),
    localAll: new Map([[hEp25, '冰之城墙'], ['9'.repeat(40), '未关联番剧']]),
    jobsByHash: new Map([[hActiveQb, { state: '下载中', percent: 42 }]]),
    queue: new Map([[hDoneInQb, 'qB 已完成']]),
    active: new Set([26]),
    queuedEpisodes: new Set(),
    completedEpisodes: new Set([27])
  };

  // 1) Exact same hash already on disk -> 本地已有 (NOT 本地已有其他版本!)
  assert.deepEqual(episodes.resourceStatus(baseState, { hash: hEp25, ep: 25 }), { exact: '本地已有', other: '', missing: false });

  // 2) Exact hash on disk but not yet linked to this anime -> 本地已有（未关联此番）
  assert.deepEqual(episodes.resourceStatus(baseState, { hash: '9'.repeat(40), ep: 25 }), { exact: '本地已有（未关联此番）', other: '', missing: false });

  // 3) Different hash for ep 25 when local file exists -> 本地已有其他版本
  assert.equal(episodes.resourceStatus(baseState, { hash: hAlt, ep: 25 }).other, '本地已有其他版本');

  // 4) Completed qB task for ep 27 WITHOUT local file -> qB 有同集已完成任务 (NEVER 本地已有其他版本!)
  assert.equal(episodes.resourceStatus(baseState, { hash: hAlt, ep: 27 }).other, 'qB 有同集已完成任务');

  // 5) Active qB task for ep 26 -> qB 里已经有这一集的下载任务
  assert.equal(episodes.resourceStatus(baseState, { hash: hAlt, ep: 26 }).other, 'qB 里已经有这一集的下载任务');

  // 6) Multi-file pack hash in feedHealth does not hijack an unrelated article's episode number
  const now = Date.now();
  const feed = {
    name: '测试番',
    uid: 'pack-test',
    error: false,
    articles: [
      { title: '[Group] 测试番 [01][1080p]', hash: hPack, ep: 1, group: 'Group', time: now - 7200000 },
      { title: '[Group] 测试番 [04][1080p]', hash: '6'.repeat(40), ep: 4, group: 'Group', time: now - 7200000 }
    ]
  };
  const gPack = { t: { media: { progress: 0, total: 12, status: 'watching' } }, eps: epsMap, order: [1, 2, 3] };
  const actions = {};
  feedHealth(feed, gPack, [], now, actions);
  assert.deepEqual(actions.missing, [4]);
});

// ============================================================================
// 7. Browser-global context integration (han.js + episodes.js + rss.js + library.js + resources.js)
// ============================================================================
test('browser bundle scripts load cleanly in shared global VM context without Node require/module', () => {
  const ctx = vm.createContext({ console, Map, Set, URLSearchParams, Date, Math, Number, String, Array, Object, RegExp, JSON });
  for (const file of ['han.js', 'episodes.js', 'rss.js', 'magnet.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx, { filename: file });
  }
  const libSrc = fs.readFileSync(path.join(__dirname, '../library.js'), 'utf8');
  vm.runInContext(libSrc.slice(0, libSrc.indexOf('function createLibrary(')), ctx, { filename: 'library.js' });
  const ok = vm.runInContext(`
    const t1 = { id: 'a', title: '冰之城墙', media: { total: 24 } };
    const t2 = { id: 'b', title: '冰之城墙 第2期', media: { total: 12 } };
    const r = episodes.resolver(titles, [t1, t2]);
    const out = r.resolve(episodes.parseRelease('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P].mkv'));
    out.task === t2 && out.ep === 1 && foldHan('氷の城壁') === '冰の城壁';
  `, ctx);
  assert.equal(ok, true);
});
