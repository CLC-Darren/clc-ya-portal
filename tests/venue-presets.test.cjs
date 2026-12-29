const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const w = {};
vm.runInNewContext(read('js/venue-presets.js'), {window:w});
const v = w.clcVenuePresets;
const group = {fullName:'DC204.奕芬牧區-紀如小組',shortName:'紀如小組',venue:'常態空間',loc:'教會本堂',slot:'night',time:'週六晚上 (20:00~22:00)'};
test('signup resolves the actual assignment instead of a stale roster placeholder', () => {
  const configs = {venues_annex_night:[{name:'副堂電梯口空地',defaultGroup:'紀如小組'}]};
  const resolved = v.resolve(group, configs);
  assert.equal(resolved.venue, '副堂電梯口空地');
  assert.equal(resolved.loc, '文化路副堂');
  assert.equal(v.fixed(v.resolve(group, {}).venue), false);
  assert.equal(v.resolve({...group, venue:'自訂場地'}, {}).venue, '自訂場地');
});
test('moving and clearing a preset preserves unrelated rows and rejects occupied venues', () => {
  const configs = {venues_annex_night:[{name:'電梯口',defaultGroup:'紀如小組'},{name:'別處',defaultGroup:'甲小組'}],
    venues_church_afternoon:[{name:'新場地',defaultGroup:''}]};
  const moved = {...group,loc:'教會本堂',slot:'afternoon',venue:'新場地'};
  v.updateAssignment(moved, configs);
  assert.equal(configs.venues_annex_night[0].defaultGroup, '');
  assert.equal(configs.venues_annex_night[1].defaultGroup, '甲小組');
  assert.equal(configs.venues_church_afternoon[0].defaultGroup, '紀如小組');
  const before = JSON.stringify(configs);
  assert.throws(() => v.updateAssignment({...group,loc:'文化路副堂',venue:'別處'},configs), /已分配/);
  assert.equal(JSON.stringify(configs), before);
  const affected = v.changedNames(configs.venues_church_afternoon,[{name:'新場地',defaultGroup:''}]);
  v.updateAssignment({...moved,venue:'常態空間'},configs);
  assert.equal(v.updateRoster([moved],configs,affected)[0].venue,'常態空間');
});
test('shared sections stay assigned and cleaning-only edits do not update roster', () => {
  const configs = {venues_annex_night:[{name:'教室(前)',defaultGroup:'紀如小組',sharedGroup:'class'},{name:'教室(後)',defaultGroup:'紀如小組',sharedGroup:'class'}]};
  v.updateAssignment({...group,loc:'文化路副堂',venue:'教室(前)'},configs);
  assert.ok(configs.venues_annex_night.every(r=>r.defaultGroup==='紀如小組'));
  assert.equal(v.changedNames([{name:'A',defaultGroup:'紀如小組',clean:'a'}],[{name:'A',defaultGroup:'紀如小組',clean:'b'}]).size,0);
});
test('space dropdown retains the roster order', () => {
  const names = ['紀如小組','才瑋小組','稏倫小組'];
  const fn = new Function('window','AdminShell','currentGroupsList','DEFAULT_OFFICIAL_GROUPS','groupRegistryLoaded',read('js/venue-admin-venues.js')+'\nreturn presetGroupOptions;');
  const options = fn({addEventListener(){}}, {}, names.map(shortName=>({shortName})), [], true)('才瑋小組');
  assert.ok(options.indexOf(names[0]) < options.indexOf(names[1]) && options.indexOf(names[1]) < options.indexOf(names[2]));
  assert.match(options, /value="才瑋小組" selected/);
});
test('signup ignores cached snapshots, tracks live settings, and keeps selected group draft', async () => {
  let listener;
  const select = {value:'',disabled:false,appendChild(){},innerHTML:''};
  const doc = {getElementById(id){return id==='groupSelect'?select:{}},createElement(){return {appendChild(){}}},addEventListener(){}};
  const app = {...w,clcRegistration:()=>({targetMonth:'2027-01'}),addEventListener(){},db:{collection(){return {where(){return {onSnapshot(o,cb){listener=cb}}}}}}};
  const refreshes = [];
  const api = new Function('window','document','firebase','alert','handleGroupChange',read('js/signup-core.js')+'\nreturn {loadSignupGroupRegistry,getSignupPreset};')(app,doc,{firestore:{FieldPath:{documentId:()=> '__name__'}}},()=>assert.fail('unexpected alert'),p=>refreshes.push(p));
  const pending = api.loadSignupGroupRegistry();
  const snapshot = (fromCache, name) => ({metadata:{fromCache},docs:[{id:'groups_registry',data:()=>({list:[group]})},{id:'venues_annex_night',data:()=>({list:[{name,defaultGroup:'紀如小組'}]})}]});
  listener(snapshot(true,'舊場地'));
  assert.equal(select.disabled,true);
  listener(snapshot(false,'電梯口'));
  await pending;
  assert.equal(select.disabled,false);
  assert.equal(api.getSignupPreset(group.fullName).venue,'電梯口');
  select.value=group.fullName;
  listener(snapshot(false,'新場地'));
  assert.equal(api.getSignupPreset(group.fullName).venue,'新場地');
  assert.deepEqual(refreshes,[true]);
  listener(snapshot(false,'新場地'));
  assert.deepEqual(refreshes,[true]);
});

test('only historical requests equivalent to the new fixed schedule are normal', () => {
  const annex = {venue:'電梯大廳',loc:'文化路副堂',slot:'afternoon',time:'週六下午 (16:00~18:00)'};
  const church = {venue:'黑玻璃區',loc:'教會本堂',slot:'night',time:'週六晚上 (20:00~22:00)'};
  assert.equal(v.matchesCurrentRequest('副堂電梯口空地','1/09',annex),true);
  assert.equal(v.matchesCurrentRequest('1/9(六)20:00申請至黑玻璃區進行小組','1/09',church),true);
  assert.equal(v.matchesCurrentRequest('1/16(六)20:00申請至黑玻璃區進行小組','1/09',church),false);
  assert.equal(v.matchesCurrentRequest('1/9(六)16:00申請至黑玻璃區進行小組','1/09',church),false);
  assert.equal(v.matchesCurrentRequest('1/9(六)20:00~21:00申請至黑玻璃區進行小組','1/09',church),false);
  assert.equal(v.matchesCurrentRequest('1/9(六)20:00~22:00申請至黑玻璃區進行小組','1/09',church),true);
  assert.equal(v.matchesCurrentRequest('副堂黑玻璃區','1/09',church),false);
  assert.equal(v.matchesCurrentRequest('黑玻璃區需要大投影','1/09',church),false);
  assert.equal(v.matchesCurrentRequest('副堂電梯口空地／聯合聚會','1/09',annex),false);
  assert.equal(v.matchesCurrentRequest('本堂電梯口空地','1/09',annex),false);
});
