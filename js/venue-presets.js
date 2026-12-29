/* Shared venue preset resolution for signup and the two admin editors.
 * The actual venue assignment wins; the roster is the legacy fallback and
 * preference when a group occupies more than one section of a shared room. */
window.clcVenuePresets = (() => {
  const keys = ['venues_church_night','venues_church_afternoon','venues_annex_night','venues_annex_afternoon'];
  const short = v => String(v || '').split('-').pop().trim();
  const norm = v => String(v || '').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  const fixed = v => !['','常態空間','未設定','n/a','na','無'].includes(norm(v));
  const roomName = v => norm(v) === '小組長辦公室' ? '辦公室' : norm(v);
  const names = g => [short(g.fullName), short(g.shortName)].filter(Boolean);
  const belongs = (row, g) => names(g).includes(short(row.defaultGroup));
  const parts = key => {
    const [, location, slot] = key.split('_');
    return { loc: location === 'annex' ? '文化路副堂' : '教會本堂', slot,
      time: slot === 'afternoon' ? '週六下午 (16:00~18:00)' : '週六晚上 (20:00~22:00)' };
  };
  function assignments(group, configs) {
    return keys.flatMap(key => (configs[key] || []).filter(row => belongs(row, group))
      .map(row => ({ key, row, ...parts(key), venue: row.name })));
  }
  function resolve(group, configs) {
    const found = assignments(group, configs);
    const pick = found.find(p => p.slot === group.slot && p.loc === group.loc && roomName(p.venue) === roomName(group.venue))
      || found.find(p => p.slot === group.slot && p.loc === group.loc)
      || found.find(p => p.slot === group.slot) || found[0];
    return pick ? { ...group, slot: pick.slot, time: pick.time, loc: pick.loc, venue: pick.venue } : group;
  }
  function select(registry, id) {
    const exact = registry.find(g => (g.fullName || g.id || g.name) === id);
    if (exact) return exact;
    const matches = registry.filter(g => names(g).includes(short(id)));
    return matches.length === 1 ? matches[0] : undefined;
  }
  function signature(group) { return [group?.slot || '', group?.loc || '', fixed(group?.venue) ? roomName(group.venue) : ''].join('|'); }
  function updateAssignment(group, configs) {
    const name = short(group.fullName || group.shortName);
    const targetKey = keys.find(k => parts(k).slot === group.slot && parts(k).loc === group.loc);
    const target = fixed(group.venue) && targetKey ? (configs[targetKey] || []).find(row => roomName(row.name) === roomName(group.venue)) : null;
    if (fixed(group.venue) && !target) throw new Error('找不到「' + group.loc + ' · ' + group.venue + '」的常態空間，請先在空間管理建立。');
    if (target && target.defaultGroup && !belongs(target, group)) throw new Error('「' + target.name + '」已分配給 ' + target.defaultGroup + '，請先調整空間設定。');
    for (const key of keys) for (const row of configs[key] || []) {
      if (!belongs(row, group)) continue;
      if (row !== target && !(target && key === targetKey && target.sharedGroup && target.sharedGroup === row.sharedGroup)) row.defaultGroup = '';
    }
    if (target) target.defaultGroup = name;
  }
  // Only groups whose actual assignments changed are updated on a space save.
  function changedNames(before, after) {
    const map = list => {
      const result = new Map();
      for (const row of list) {
        const name = short(row.defaultGroup);
        if (!name) continue;
        if (!result.has(name)) result.set(name, []);
        result.get(name).push(roomName(row.name));
      }
      for (const values of result.values()) values.sort();
      return result;
    };
    const a = map(before), b = map(after);
    return new Set([...a.keys(), ...b.keys()].filter(name => JSON.stringify(a.get(name)) !== JSON.stringify(b.get(name))));
  }
  function updateRoster(registry, configs, affected) {
    return registry.map(g => {
      if (!names(g).some(n => affected.has(n))) return g;
      return assignments(g,configs).length ? resolve(g,configs) : { ...g, venue: '常態空間' };
    });
  }
  function configLists(docs, defaults = {}) {
    return Object.fromEntries(keys.map((key,i) => {
      const saved = docs[i]?.data()?.list;
      return [key, JSON.parse(JSON.stringify(Array.isArray(saved) ? saved : defaults[key] || []))];
    }));
  }
  // A previously requested room is no longer an exception once it exactly
  // matches the current fixed schedule. Only recognize known booking phrases;
  // never discard a different date, time, location, room or extra requirement.
  function matchesCurrentRequest(record, weekDate, preset) {
    if (!preset || !fixed(preset.venue) || typeof record !== 'string') return false;
    let text = norm(record).replace(/[。.]$/, '');
    const date = text.match(/^(\d{1,2})[\/月](\d{1,2})(?:日)?(?:\((?:週|星期)?六\))?/);
    if (date) {
      const week = String(weekDate).split('/').map(Number);
      if (Number(date[1]) !== week[0] || Number(date[2]) !== week[1]) return false;
      text = text.slice(date[0].length);
    }
    const requestedSlot = text.match(/^(?:週六|星期六)?(下午|晚上)/);
    if (requestedSlot) {
      if ((requestedSlot[1] === '下午' ? 'afternoon' : 'night') !== preset.slot) return false;
      text = text.slice(requestedSlot[0].length);
    }
    const requestedTime = text.match(/^(\d{1,2}):(\d{2})(?:[~～至-](\d{1,2}):(\d{2}))?/);
    if (requestedTime) {
      const actualTime = String(preset.time || '').match(/(\d{1,2}):(\d{2})\s*[~～至-]\s*(\d{1,2}):(\d{2})/);
      if (!actualTime || Number(requestedTime[1]) !== Number(actualTime[1]) || requestedTime[2] !== actualTime[2]) return false;
      if (requestedTime[3] && (Number(requestedTime[3]) !== Number(actualTime[3]) || requestedTime[4] !== actualTime[4])) return false;
      text = text.slice(requestedTime[0].length);
    }
    text = text.replace(/^(?:申請(?:借用|使用|至|到)?|借用|改至|改到)/, '');
    const location = text.match(/^(文化路副堂|教會本堂|副堂|本堂)[·:：-]?/);
    if (location) {
      const loc = location[1].includes('副堂') ? '文化路副堂' : '教會本堂';
      if (loc !== preset.loc) return false;
      text = text.slice(location[0].length);
    }
    const equivalentRoom = value => {
      const room = roomName(value);
      // Explicit legacy wording used for this one annex space.
      return preset.loc === '文化路副堂' && ['電梯口空地','電梯大廳'].includes(room) ? '電梯大廳' : room;
    };
    const expected = equivalentRoom(preset.venue);
    return equivalentRoom(text) === expected ||
      equivalentRoom(text.replace(/(?:進行小組聚會|進行小組|小組聚會|聚會)$/, '')) === expected;
  }
  return { keys, short, fixed, names, select, resolve, signature, updateAssignment, changedNames, updateRoster, configLists, matchesCurrentRequest };
})();
