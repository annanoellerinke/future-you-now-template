begin;
insert into auth.users(id,aud,role,email,created_at,updated_at)
values
('ac09f5f2-0b62-4ecf-b324-2b4cfe600001','authenticated','authenticated','calendar-test-a@example.invalid',now(),now()),
('ac09f5f2-0b62-4ecf-b324-2b4cfe600002','authenticated','authenticated','calendar-test-b@example.invalid',now(),now());
insert into public.planner_states(user_id,revision,data)
values('ac09f5f2-0b62-4ecf-b324-2b4cfe600002',5,'{"fixture":"B"}');
insert into storage.objects(bucket_id,name,owner_id)
values('planner-photos','ac09f5f2-0b62-4ecf-b324-2b4cfe600002/isolation-test.webp','ac09f5f2-0b62-4ecf-b324-2b4cfe600002');
set local role authenticated;
select set_config('request.jwt.claim.sub','ac09f5f2-0b62-4ecf-b324-2b4cfe600001',true);
do $test$
declare result jsonb; denied boolean; affected integer;
begin
  if auth.uid() <> 'ac09f5f2-0b62-4ecf-b324-2b4cfe600001'::uuid then raise exception 'FAIL: user binding'; end if;
  if (select count(*) from public.planner_states) <> 0 then raise exception 'FAIL: user A can see user B calendar'; end if;
  result := public.save_planner_state(0,'{"fixture":"A","step":1}');
  if result <> '{"ok":true,"conflict":false,"revision":1}'::jsonb then raise exception 'FAIL: initial CAS %', result; end if;
  result := public.save_planner_state(1,'{"fixture":"A","step":2}');
  if result <> '{"ok":true,"conflict":false,"revision":2}'::jsonb then raise exception 'FAIL: valid CAS %', result; end if;
  result := public.save_planner_state(1,'{"fixture":"STALE"}');
  if result <> '{"ok":false,"conflict":true,"revision":2}'::jsonb then raise exception 'FAIL: stale CAS %', result; end if;
  if (select data->>'fixture' from public.planner_states) <> 'A' or (select data->>'step' from public.planner_states) <> '2' then raise exception 'FAIL: stale save changed state'; end if;
  if (select count(*) from public.planner_states) <> 1 then raise exception 'FAIL: read isolation after own save'; end if;
  denied := false;
  begin update public.planner_states set data='{"bypass":true}'; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: direct write bypasses CAS'; end if;
  denied := false;
  begin perform 1 from public.provider_connections; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: token table exposed'; end if;
  denied := false;
  begin perform 1 from public.notion_occurrence_links; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: imported-link table exposed'; end if;
  denied := false;
  begin perform public.claim_provider_refresh(auth.uid(),'notion',1); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: refresh RPC exposed'; end if;
  denied := false;
  begin perform public.save_provider_connection(auth.uid(),'notion','fake'); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: token RPC exposed'; end if;
  denied := false;
  begin perform public.save_planner_state(2,'[]'); exception when invalid_parameter_value then denied := true; end;
  if not denied then raise exception 'FAIL: non-object state accepted'; end if;
  denied := false;
  begin perform public.save_planner_state(2,jsonb_build_object('payload',repeat('x',2097152))); exception when invalid_parameter_value then denied := true; end;
  if not denied then raise exception 'FAIL: oversized state accepted'; end if;
  if (select count(*) from storage.objects where bucket_id='planner-photos') <> 0 then raise exception 'FAIL: user A can see user B photo'; end if;
  insert into storage.objects(bucket_id,name,owner_id)
    values('planner-photos','ac09f5f2-0b62-4ecf-b324-2b4cfe600001/isolation-test.webp','ac09f5f2-0b62-4ecf-b324-2b4cfe600001');
  if (select count(*) from storage.objects where bucket_id='planner-photos') <> 1 then raise exception 'FAIL: own photo read'; end if;
  denied := false;
  begin insert into storage.objects(bucket_id,name,owner_id) values('planner-photos','ac09f5f2-0b62-4ecf-b324-2b4cfe600002/forbidden.webp','ac09f5f2-0b62-4ecf-b324-2b4cfe600001');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: cross-user photo insert'; end if;
  denied := false;
  begin update storage.objects set name='ac09f5f2-0b62-4ecf-b324-2b4cfe600002/renamed.webp' where name='ac09f5f2-0b62-4ecf-b324-2b4cfe600001/isolation-test.webp';
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: photo moved into another user folder'; end if;
  update storage.objects set metadata='{"forbidden":true}' where name='ac09f5f2-0b62-4ecf-b324-2b4cfe600002/isolation-test.webp';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL: cross-user photo update'; end if;
end $test$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','ac09f5f2-0b62-4ecf-b324-2b4cfe600002',true);
do $test$
declare result jsonb;
begin
  if (select count(*) from public.planner_states) <> 1 or (select data->>'fixture' from public.planner_states) <> 'B' then raise exception 'FAIL: user B calendar isolation'; end if;
  result := public.save_planner_state(5,'{"fixture":"B","step":2}');
  if result <> '{"ok":true,"conflict":false,"revision":6}'::jsonb then raise exception 'FAIL: user B CAS %', result; end if;
  if (select count(*) from storage.objects where bucket_id='planner-photos') <> 1 then raise exception 'FAIL: user B photo isolation'; end if;
end $test$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $test$
declare denied boolean;
begin
  denied := false;
  begin perform 1 from public.planner_states; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: anonymous calendar access'; end if;
  denied := false;
  begin perform public.save_planner_state(0,'{"anonymous":true}'); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: anonymous save'; end if;
  denied := false;
  begin perform 1 from public.provider_connections; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL: anonymous token access'; end if;
  if (select count(*) from storage.objects where bucket_id='planner-photos') <> 0 then raise exception 'FAIL: anonymous photo access'; end if;
end $test$;
reset role;
rollback;
select 'PASS: calendar RLS, stale revision CAS, private token/link access, private photo path isolation, and anonymous denial; all fixtures rolled back' as verification,
       (select count(*) from auth.users where id in ('ac09f5f2-0b62-4ecf-b324-2b4cfe600001','ac09f5f2-0b62-4ecf-b324-2b4cfe600002')) as remaining_fixture_users,
       (select count(*) from public.planner_states where user_id in ('ac09f5f2-0b62-4ecf-b324-2b4cfe600001','ac09f5f2-0b62-4ecf-b324-2b4cfe600002')) as remaining_fixture_calendars,
       (select count(*) from storage.objects where name like 'ac09f5f2-0b62-4ecf-b324-2b4cfe60000%') as remaining_fixture_photos;
