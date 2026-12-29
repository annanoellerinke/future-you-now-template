import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOnboardingDraft, createOnboardingDraft, createDraftHabit, defaultPalette, displayPalette, firstDraftDate, isOnboardingDraft, onboardingPreview, openingDate, paletteErrors, safeReference, validateDraftStep } from '../src/lib/onboarding.ts';
import { emptyState, occurrencesForDate, setOccurrence } from '../src/lib/domain.ts';
import { validateState } from '../src/lib/validate.ts';

function draft() {
  const d = createOnboardingDraft('2027-01-15');
  d.timezone = 'America/Chicago'; d.path = 'mini'; d.day = 'Time to write and enjoy the evening.';
  d.goals = [{ id: 'essay', title: 'Finish a personal essay', why: '' }, { id: 'energy', title: 'Feel more energetic', why: '' }];
  d.habits = [{ ...createDraftHabit('essay'), id: 'writing', title: 'Write for 15 minutes', frequency: 'weekly', weekdays: [1,3,5], cue: 'After coffee' }];
  d.intention = 'Make room for creativity.';
  return d;
}
test('confirmation carries approved schedules, start, colors and intention into calendar', () => {
  const d = draft(); const s = emptyState();
  d.milestone = { enabled: true, title: 'Finish a draft', goalId: 'essay', targetDate: '2027-01-31' };
  applyOnboardingDraft(s, d);
  assert.equal(s.profile.onboarded, true);
  assert.equal(s.profile.firstMonth, '2027-01');
  assert.equal(s.profile.palette?.accent, '#191815');
  assert.equal(s.profile.idealDay, d.day);
  assert.equal(s.intentions['2027-01'], d.intention);
  assert.equal(s.habits[0].cue, 'After coffee');
  assert.equal(s.milestones[0].targetDate, '2027-01-31');
  assert.deepEqual(s.milestones[0].habitIds, ['writing']);
  assert.equal(occurrencesForDate(s, '2027-01-13').length, 0);
  assert.equal(occurrencesForDate(s, '2027-01-15').length, 1);
  assert.equal(occurrencesForDate(s, '2027-01-16').length, 0);
});
test('retrying final save is idempotent and preserves existing calendar history', () => {
  const d = draft(); const s = emptyState();
  s.goals.push({id:'existing',title:'An earlier goal',why:'Keep it'});
  s.notes['2026-12-01'] = 'A private note';
  s.intentions['2026-12'] = 'Rest';
  applyOnboardingDraft(s,d); applyOnboardingDraft(s,d);
  assert.equal(s.goals.length,3); assert.equal(s.habits.length,1);
  assert.equal(s.notes['2026-12-01'],'A private note');
  assert.equal(s.intentions['2026-12'],'Rest');
});
test('goals can remain without habits and blank schedules are never silently assigned', () => {
  const d = draft(); d.habits=[];
  assert.deepEqual(validateDraftStep(d,'save'),[]);
  d.habits = [{...createDraftHabit('essay'),title:'Write'}];
  assert.match(validateDraftStep(d,'review').join(' '),/how often/);
  d.habits[0].enabled=false;
  assert.deepEqual(validateDraftStep(d,'review'),[]);
});
test('invalid dates and milestones prevent commit without changing existing state', () => {
  const d = draft(); const s = emptyState();
  d.month='2027-02';
  assert.throws(()=>applyOnboardingDraft(s,d),/first month/);
  assert.equal(s.goals.length,0);
  d.month='2027-01';
  d.milestone={enabled:true,title:'Draft',goalId:'essay',targetDate:'2027-01-10'};
  assert.match(validateDraftStep(d,'month').join(' '),/on or after/);
});
test('flexible days per week is distinct from assigned weekdays', () => {
  const d = draft(); d.habits[0].weekdays=[]; d.habits[0].weeklyTarget=3;
  assert.deepEqual(validateDraftStep(d,'review'),[]);
  d.habits[0].weekdays=[1];
  assert.match(validateDraftStep(d,'review').join(' '),/1–7/);
});
test('personal references and readable palette are validated before completion', () => {
  assert.equal(safeReference('https://www.pinterest.com/example/board','pinterest'),true);
  assert.equal(safeReference('https://pin.it/abcd','pinterest'),true);
  assert.equal(safeReference('https://pinterest.com.attacker.example','pinterest'),false);
  assert.equal(safeReference('javascript:alert(1)','notion'),false);
  const d=draft(); d.palette.accent=d.palette.paper;
  assert.equal(paletteErrors(d.palette).length,1);
});
test('drafts can resume with incomplete fields, but corrupt drafts are rejected', () => {
  const d=createOnboardingDraft('2027-01-15');
  assert.equal(isOnboardingDraft(d),true);
  assert.equal(isOnboardingDraft({...d,step:'unknown'}),false);
  assert.equal(isOnboardingDraft({...d,photos:[{id:'remote',src:'https://example.com/photo.png'}]}),false);
});

test('a changed retry updates its own goals, schedule, photo, milestone and intention', () => {
  const d = draft(); let s = emptyState();
  d.photos = [{id:'my-photo',src:'data:image/jpeg;base64,AA==',alt:'First image',favorite:false}];
  d.milestone={enabled:true,title:'First milestone',goalId:'essay',targetDate:'2027-01-31'};
  applyOnboardingDraft(s,d);
  s = validateState(s); // A retry can occur after a device/cloud round trip.
  d.goals[0].title='A revised essay goal';
  d.habits[0].title='Write for 20 minutes'; d.habits[0].weekdays=[]; d.habits[0].weeklyTarget=3;
  d.habits[0].cue='After breakfast';
  d.photos[0].alt='Revised image description'; d.photos[0].favorite=true;
  d.milestone.title='A revised milestone'; d.milestone.targetDate='2027-01-29';
  d.intention='A revised intention';
  applyOnboardingDraft(s,d);
  assert.equal(s.goals.find(g=>g.id==='essay')?.title,d.goals[0].title);
  assert.equal(s.habits.length,1); assert.equal(s.habits[0].weeklyTarget,3);
  assert.equal(s.habits[0].cue,'After breakfast');
  assert.equal(s.photos.length,1); assert.equal(s.photos[0].alt,d.photos[0].alt); assert.equal(s.photos[0].favorite,true);
  assert.equal(s.milestones.length,1); assert.equal(s.milestones[0].title,d.milestone.title);
  assert.equal(s.milestones[0].targetDate,'2027-01-29');
  assert.equal(s.intentions['2027-01'],'A revised intention');
  const once=structuredClone(s); applyOnboardingDraft(s,d); assert.deepEqual(s,once);
});

test('a retry removes deselected batch records without touching unrelated plan records', () => {
  const d=draft(); const s=emptyState();
  s.goals=[{id:'older-goal',title:'Keep my old goal',why:'History'}];
  s.habits=[{id:'older-habit',title:'An older routine',goalId:'older-goal',frequency:'daily',weekdays:[],monthDay:1,startDate:'2026-01-01'}];
  s.photos=[{id:'older-photo',src:'data:image/jpeg;base64,AA==',alt:'Keep this image',favorite:true}];
  s.milestones=[{id:'older-milestone',goalId:'older-goal',title:'An older milestone',month:'2026-12',done:true,habitIds:['older-habit']}];
  d.photos=[{id:'draft-photo',src:'data:image/jpeg;base64,AA==',alt:'Draft image',favorite:false}];
  d.milestone={enabled:true,title:'Draft milestone',goalId:'essay',targetDate:'2027-01-31'};
  applyOnboardingDraft(s,d);
  d.goals=d.goals.filter(g=>g.id!=='energy'); d.habits[0].enabled=false;
  d.photos=[]; d.milestone.enabled=false;
  applyOnboardingDraft(s,d);
  assert.deepEqual(s.habits.map(h=>h.id),['older-habit']);
  assert.deepEqual(s.photos.map(p=>p.id),['older-photo']);
  assert.deepEqual(s.milestones.map(m=>m.id),['older-milestone']);
  assert.deepEqual(s.goals.map(g=>g.id),['older-goal','essay']);
  assert.deepEqual(s.onboardingBatches?.[d.id].habitIds,[]);
});

test('existing intentions, profile history and nonempty references survive a new draft and retries', () => {
  const d=draft(); const s=emptyState();
  s.profile={...s.profile,onboarded:true,startDate:'2026-01-01',firstMonth:'2026-01',idealDay:'My existing ordinary day',referenceLinks:{notion:'https://www.notion.so/old',pinterest:'https://pin.it/old'}};
  s.intentions['2027-01']='My existing January intention';
  s.notes['2026-01-02']='A note to keep';
  const original=structuredClone(s);
  d.references={notion:'https://www.notion.so/New-11111111222243338444555555555555',pinterest:''};
  d.notionImportSkipped=true;
  applyOnboardingDraft(s,d); d.intention='Another draft intention'; applyOnboardingDraft(s,d);
  assert.equal(s.intentions['2027-01'],original.intentions['2027-01']);
  assert.equal(s.profile.startDate,original.profile.startDate);
  assert.equal(s.profile.firstMonth,original.profile.firstMonth);
  assert.equal(s.profile.idealDay,original.profile.idealDay);
  assert.deepEqual(s.profile.referenceLinks,original.profile.referenceLinks);
  assert.deepEqual(s.notes,original.notes);
  assert.equal(s.onboardingBatches?.[d.id].intention,undefined);
});

test('retry can correct its own initial month and day without leaving its former intention', () => {
  const d=draft(); const s=emptyState(); applyOnboardingDraft(s,d);
  d.month='2027-02'; d.startDate='2027-02-01'; d.day='A revised ordinary day'; d.references.notion='https://www.notion.so/New-11111111222243338444555555555555';
  d.notionImportSkipped=true;
  applyOnboardingDraft(s,d);
  assert.equal(s.profile.firstMonth,'2027-02'); assert.equal(s.profile.startDate,'2027-02-01');
  assert.equal(s.profile.idealDay,d.day); assert.equal(s.intentions['2027-01'],undefined);
  assert.equal(s.intentions['2027-02'],d.intention);
  s.intentions['2027-02']='Edited later in Monthly Reflection';
  d.intention='A stale retry must not erase a later edit'; applyOnboardingDraft(s,d);
  assert.equal(s.intentions['2027-02'],'Edited later in Monthly Reflection');
});

test('a batch never claims matching IDs that already belong to existing records', () => {
  const d=draft(); const s=emptyState();
  s.goals=[{id:'essay',title:'Existing title',why:'Existing reason'}];
  s.habits=[{id:'writing',title:'Existing routine',frequency:'daily',weekdays:[],monthDay:1,startDate:'2026-01-01'}];
  applyOnboardingDraft(s,d);
  d.goals[0].title='Changed draft title'; d.habits=[]; applyOnboardingDraft(s,d);
  assert.equal(s.goals[0].title,'Existing title'); assert.equal(s.habits[0].title,'Existing routine');
  assert.equal(s.onboardingBatches?.[d.id].goalIds.includes('essay'),false);
  assert.equal(s.onboardingBatches?.[d.id].habitIds.includes('writing'),false);
});

test('recorded progress rejects destructive retries atomically while identical retries remain safe', () => {
  const d=draft(); let s=emptyState(); applyOnboardingDraft(s,d);
  setOccurrence(s,'2027-01-15','writing:2027-01-15','done');
  s=validateState(s); applyOnboardingDraft(s,d);
  const before=structuredClone(s);
  d.goals[0].title='A different draft goal'; d.habits[0].enabled=false;
  assert.throws(()=>applyOnboardingDraft(s,d),/recorded progress/);
  assert.deepEqual(s,before);
});

test('unchanged image sources retain uploaded references on retry and changed images remain editable', () => {
  const d=draft(); const s=emptyState();
  d.photos=[{id:'photo',src:'data:image/jpeg;base64,AA==',alt:'A photo',favorite:false}];
  applyOnboardingDraft(s,d); s.photos[0].src='storage:user/fingerprint.jpeg';
  d.photos[0].alt='An improved description'; applyOnboardingDraft(s,d);
  assert.equal(s.photos[0].src,'storage:user/fingerprint.jpeg');
  assert.equal(s.photos[0].alt,'An improved description');
  d.photos[0].src='data:image/jpeg;base64,AQ=='; applyOnboardingDraft(s,d);
  assert.equal(s.photos[0].src,d.photos[0].src);
  s.dailyPhotoIds['2027-01-15']=['photo'];
  const before=structuredClone(s); d.photos=[];
  assert.throws(()=>applyOnboardingDraft(s,d),/recorded progress/); assert.deepEqual(s,before);
});

test('saved draft guard rejects null or malformed nested values without throwing', () => {
  const d=draft();
  const malformed: unknown[]=[null,[],{...d,goals:[null]},{...d,habits:[null]},{...d,photos:[null]},
    {...d,documents:[null]},{...d,milestone:null},{...d,references:null},{...d,palette:null},
    {...d,palette:{accent:'#111111',red:'#222222',ink:'#333333',wrong:'#ffffff'}},
    {...d,palette:{...d.palette,extra:'#111111'}},{...d,completed:'yes'},
    {...d,habits:[{...d.habits[0],monthDay:NaN}]},
    {...d,goals:[d.goals[0],d.goals[0]]},
    {...d,photos:[{id:'photo',src:'data:image/jpeg;base64,AA==',alt:'Image',favorite:false,crop:{x:0,y:0,width:20,height:10,sourceWidth:10,sourceHeight:10}}]},
  ];
  for(const value of malformed) { assert.doesNotThrow(()=>isOnboardingDraft(value)); assert.equal(isOnboardingDraft(value),false); }
  const partial=createOnboardingDraft('2027-01-15'); partial.month=''; partial.startDate='';
  partial.habits=[createDraftHabit()]; partial.habits[0].monthDay=0;
  assert.equal(isOnboardingDraft(partial),true,'Incomplete form input can still resume.');
});

test('stale drafts cannot overwrite later edits to any owned record', () => {
  const changes = [
    (s: ReturnType<typeof emptyState>) => { s.goals[0].title='Later change in My Goals'; },
    (s: ReturnType<typeof emptyState>) => { s.habits[0].endDate='2027-01-20'; },
    (s: ReturnType<typeof emptyState>) => { s.photos[0].favorite=true; },
    (s: ReturnType<typeof emptyState>) => { s.photos[0].src='data:image/jpeg;base64,AQ=='; },
    (s: ReturnType<typeof emptyState>) => { s.milestones[0].done=true; },
  ];
  for (const change of changes) {
    const d=draft(); let s=emptyState();
    d.photos=[{id:'photo',src:'data:image/jpeg;base64,AA==',alt:'Original image',favorite:false}];
    d.milestone={enabled:true,title:'Original milestone',goalId:'essay',targetDate:'2027-01-31'};
    applyOnboardingDraft(s,d); s=validateState(s); change(s);
    const before=structuredClone(s);
    assert.throws(()=>applyOnboardingDraft(s,d),/saved plan changed after this draft/);
    assert.deepEqual(s,before);
  }
});

test('stale drafts cannot restore records that the user later deleted', () => {
  const removals = [
    (s: ReturnType<typeof emptyState>) => { s.goals=s.goals.filter(g=>g.id!=='essay'); },
    (s: ReturnType<typeof emptyState>) => { s.habits=[]; },
    (s: ReturnType<typeof emptyState>) => { s.photos=[]; },
    (s: ReturnType<typeof emptyState>) => { s.milestones=[]; },
  ];
  for (const remove of removals) {
    const d=draft(); const s=emptyState();
    d.photos=[{id:'photo',src:'data:image/jpeg;base64,AA==',alt:'Original image',favorite:false}];
    d.milestone={enabled:true,title:'Original milestone',goalId:'essay',targetDate:'2027-01-31'};
    applyOnboardingDraft(s,d); remove(s);
    const before=structuredClone(s);
    assert.throws(()=>applyOnboardingDraft(s,d),/cannot overwrite or restore/);
    assert.deepEqual(s,before);
  }
});

test('older ownership metadata can resume unchanged but cannot claim an unknown edited version', () => {
  const d=draft(); const s=emptyState(); applyOnboardingDraft(s,d);
  delete s.onboardingBatches![d.id].lastApplied;
  assert.doesNotThrow(()=>validateState(s));
  applyOnboardingDraft(s,d);
  assert.ok(s.onboardingBatches![d.id].lastApplied?.goals.essay);
  delete s.onboardingBatches![d.id].lastApplied;
  s.goals[0].title='A later change with no old fingerprint';
  const before=structuredClone(s);
  assert.throws(()=>applyOnboardingDraft(s,d),/saved plan changed/);
  assert.deepEqual(s,before);
});

test('switching away from monthly recurrence normalizes an irrelevant invalid monthly date', () => {
  for (const frequency of ['daily','weekly'] as const) {
    const d=draft(); const s=emptyState();
    d.habits[0].frequency=frequency; d.habits[0].monthDay=0;
    if (frequency==='daily') d.habits[0].weekdays=[];
    assert.deepEqual(validateDraftStep(d,'save'),[]);
    applyOnboardingDraft(s,d);
    assert.equal(s.habits[0].monthDay,1);
    assert.doesNotThrow(()=>validateState(s));
  }
  const d=draft(); const s=emptyState();
  d.habits[0].frequency='monthly'; d.habits[0].monthDay=0;
  assert.throws(()=>applyOnboardingDraft(s,d),/Choose a monthly date/);
  assert.deepEqual(s,emptyState());
});

test('the previous default displays as ink, while a custom palette survives draft and save', () => {
  const previous = { accent: '#10399b', red: '#9e2423', ink: '#3E2A1E', paper: '#F5EDDF' };
  const custom = { ...previous, paper: '#F6EEDE' };
  assert.deepEqual(displayPalette(), defaultPalette);
  assert.deepEqual(displayPalette(previous), defaultPalette);
  assert.equal(previous.accent, '#10399b');
  assert.deepEqual(displayPalette(custom), custom);
  const d = draft();
  d.palette = displayPalette(custom);
  const s = emptyState();
  applyOnboardingDraft(s, d);
  assert.deepEqual(s.profile.palette, custom);
  assert.deepEqual(paletteErrors(defaultPalette), []);
});

test('a single habit needs no goal, and a future weekday opens on its first scheduled day', () => {
  const d = createOnboardingDraft('2028-01-01');
  assert.match(validateDraftStep(d, 'save').join(' '), /habit or a goal/);
  d.habits.push({ ...createDraftHabit(), title: 'Read every Friday', frequency: 'weekly', weekdays: [5] });
  assert.deepEqual(validateDraftStep(d, 'save'), []);
  assert.match(validateDraftStep(d, 'goals').join(' '), /one goal/);
  assert.equal(firstDraftDate(d), '2028-01-07');
  assert.equal(openingDate(d, '2027-12-01'), '2028-01-07');
  assert.equal(openingDate(d, '2028-01-04'), '2028-01-04');
  const s = emptyState();
  const before = structuredClone(s);
  const preview = onboardingPreview(s, d, '2027-12-01');
  assert.deepEqual(s, before);
  assert.equal(preview.habits[0].title, 'Read every Friday');
  assert.deepEqual(preview.photos, []);
  applyOnboardingDraft(s, d);
  assert.equal(s.goals.length, 0);
  assert.deepEqual(occurrencesForDate(validateState(s), preview.date), preview.habits);
  d.habits[0].enabled = false;
  assert.match(validateDraftStep(d, 'save').join(' '), /habit or a goal/);
});

test('a first-page preview uses the real schedule, flexible section and goal-based photos', () => {
  const d = draft();
  d.habits.push(
    { ...createDraftHabit('energy'), title: 'Move a little', frequency: 'weekly', weekdays: [], weeklyTarget: 3 },
    { ...createDraftHabit('energy'), title: 'Saturday hike', frequency: 'weekly', weekdays: [6] },
  );
  d.photoCount = 2;
  d.photos = ['older', 'favorite', 'essay-photo'].map((id, i) => ({
    id, src: 'data:image/jpeg;base64,YWJj', alt: id, favorite: i === 1, goalId: i === 2 ? 'essay' : undefined,
  }));
  const s = emptyState();
  const preview = onboardingPreview(s, d, '2027-01-01');
  assert.equal(preview.date, '2027-01-15');
  assert.deepEqual(preview.photos.map(p => p.id), ['essay-photo', 'favorite']);
  assert.deepEqual(preview.habits.map(h => h.title), ['Write for 15 minutes']);
  assert.deepEqual(preview.flexible.map(w => w.target), [3]);
  assert.deepEqual(s.photos, []);
  applyOnboardingDraft(s, d);
  assert.deepEqual(onboardingPreview(s, d, '2027-01-01'), preview);
});

test('unsent notes survive a reload and need confirmation before import or save', () => {
  const d = draft();
  d.step = 'assets'; d.intakeTab = 'text'; d.pendingNotes = 'Write one paragraph';
  assert.equal(isOnboardingDraft(JSON.parse(JSON.stringify(d))), true);
  assert.match(validateDraftStep(d, 'assets').join(' '), /add your notes/);
  assert.match(validateDraftStep(d, 'save').join(' '), /add your notes/);
  assert.equal(isOnboardingDraft({ ...d, pendingNotes: ['invalid'] }), false);
});
