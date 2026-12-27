// AniList GraphQL 客户端（https://graphql.anilist.co）
// 作为第二数据源给作品做交叉校验：补开播日、总话数、别名、题材与参考评分。
// 注意：AniList 不索引中文标题，所以优先用 yuc.wiki 抓到的日文原名去查，命中率很高。
const net = require('./netproxy');

const QUERY = 'query($s:String){Page(perPage:8){media(search:$s,type:ANIME){id title{romaji native english} synonyms startDate{year month day} episodes averageScore status genres season seasonYear coverImage{extraLarge large medium}}}}';

async function post(json, timeoutMs) {
  const body = JSON.stringify(json);
  const res = await net.request('https://graphql.anilist.co/', {
    method: 'POST', body: body, timeoutMs: timeoutMs || 15000,
    accept: 'application/json', headers: { 'Content-Type': 'application/json' }
  });
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  try { return JSON.parse(res.body.toString('utf8')); } catch (e) { throw new Error('返回内容不是 JSON'); }
}

const titles=require('../library')
const normName=titles.canonical

// 搜索并归一化 [{id,native,romaji,english,synonyms,startDate,episodes,score,status,genres,season,seasonYear,cover}]
async function searchAnime(keyword) {
  const d = await post({ query: QUERY, variables: { s: keyword } });
  const media = (((d || {}).data || {}).Page || {}).media || [];
  return media.map((m) => {
    const sd = m.startDate || {};
    const y = sd.year, mo = sd.month, da = sd.day;
    return {
      id: m.id,
      native: (m.title || {}).native || '',
      romaji: (m.title || {}).romaji || '',
      english: (m.title || {}).english || '',
      synonyms: Array.isArray(m.synonyms) ? m.synonyms.filter(Boolean) : [],
      startDate: y ? (String(y) + '-' + String(mo || 1).padStart(2, '0') + '-' + String(da || 1).padStart(2, '0')) : '',
      episodes: typeof m.episodes === 'number' ? m.episodes : 0,
      score: typeof m.averageScore === 'number' ? Math.round(m.averageScore) / 10 : 0,
      status: m.status || '',
      genres: Array.isArray(m.genres) ? m.genres.filter(Boolean) : [],
      season: m.season || '',
      seasonYear: typeof m.seasonYear === 'number' ? m.seasonYear : 0,
      cover: ((m.coverImage || {}).extraLarge || (m.coverImage || {}).large || (m.coverImage || {}).medium || '')
    };
  });
}

function pick(list,keyword){ return titles.pick(keyword,list) }

// 用日文原名/中文名查到一条最匹配的作品
async function lookup(keyword) {
  const list = await searchAnime(keyword);
  const hit = pick(list, keyword);
  if (!hit) return { ok: false, error: '没有匹配到条目', candidates: list.slice(0, 5).map((x) => x.native || x.romaji) };
  const aliases = Array.from(new Set(
    [hit.native, hit.romaji, hit.english, ...(hit.synonyms || [])].filter(Boolean)
  ));
  return {
    ok: true,
    matched: hit.native || hit.romaji,
    activedAt: hit.startDate,
    episodes: hit.episodes,
    score: hit.score,
    cover: hit.cover || '',
    aliases,
    genres: hit.genres || [],
    season: hit.season || '',
    seasonYear: hit.seasonYear || 0,
    status: hit.status || '',
    source: 'anilist',
    candidates: list.slice(0, 5).map((x) => x.native || x.romaji)
  };
}

module.exports = { searchAnime, pick, lookup, normName };
