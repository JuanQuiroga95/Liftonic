import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {PGlite} from '@electric-sql/pglite';
import {FIT_REGISTRO_SCHEMA} from '../src/lib/fitness/schemaRegistro.ts';
import {TRAINING_HISTORY_SCHEMA,TRAINING_HISTORY_DETALLE} from '../src/lib/fit/training-schema.ts';
import {FITNESS_MIGRATIONS} from '../src/lib/fitness/migrations.ts';
test('Liftonic identity bridge preserves passwords, maps ownership, imports media and repeats without duplicates',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE TABLE users(id UUID PRIMARY KEY,role TEXT,name TEXT,username TEXT,password_hash TEXT,avatar_url TEXT,professor_id UUID REFERENCES users(id));
   CREATE TABLE exercises(id UUID PRIMARY KEY,name TEXT,description TEXT);
   CREATE TABLE exercise_media(id UUID PRIMARY KEY,exercise_id UUID,type TEXT,url TEXT);
   CREATE TABLE anamnesis(id UUID PRIMARY KEY,user_id UUID,is_active BOOLEAN,training_goal TEXT);
   INSERT INTO users VALUES('00000000-0000-4000-8000-000000000001','PROFESSOR','Profe','profe','original-password',NULL,NULL),
   ('00000000-0000-4000-8000-000000000002','ALUMNO','Alumno','alumno','student-password',NULL,'00000000-0000-4000-8000-000000000001');
   INSERT INTO exercises VALUES('00000000-0000-4000-8000-000000000003','Sentadilla','Técnica propia');
   INSERT INTO exercise_media VALUES('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','LINK','https://media.example/video.mp4');
   INSERT INTO anamnesis VALUES('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000002',true,'Fuerza');`);
  await db.exec(`CREATE TABLE workout_logs(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),student_id UUID,routine_title TEXT,day_name TEXT,performed_on DATE,comment TEXT,exercises JSONB);`);
  const client={query:async(sql:string,args?:unknown[])=>/pg_advisory_xact_lock/.test(sql)?{rows:[]}:args?.length?db.query(sql,args):(await db.exec(sql)).at(-1)||{rows:[]},release:()=>{}};
  const code=ts.transpileModule(fs.readFileSync('src/lib/fitness/setup.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const mod={exports:{} as {syncAccounts:(id:string)=>Promise<any>}};
  new Function('require','module','exports',code)((id:string)=>id==='@/lib/db'?{pool:{connect:async()=>client}}:id.includes('training-schema')?{TRAINING_HISTORY_SCHEMA,TRAINING_HISTORY_DETALLE}:id.includes('schemaRegistro')?{FIT_REGISTRO_SCHEMA}:id.includes('fit/schema')?{ensureFitSchema:async()=>{}}:{FITNESS_MIGRATIONS:[...FITNESS_MIGRATIONS,"INSERT INTO fit_ejercicios(nombre,nombre_normalizado,origen) VALUES('Sentadilla','sentadilla','liftonic') ON CONFLICT DO NOTHING"]},mod,mod.exports);
  const id='00000000-0000-4000-8000-000000000002';
  const first=await mod.exports.syncAccounts(id);
  const again=await mod.exports.syncAccounts(id);
  assert.equal(first.id,again.id);
  assert.equal(first.rol,'cliente_fit');
  assert.equal((await db.query<{n:number}>('SELECT count(*)::int n FROM fit_clientes')).rows[0].n,1);
  assert.equal((await db.query<{n:number}>('SELECT count(*)::int n FROM fit_anamnesis')).rows[0].n,1);
  assert.equal((await db.query<{video_tipo:string}>('SELECT video_tipo FROM fit_ejercicios')).rows[0].video_tipo,'UPLOAD');
  assert.equal((await db.query<{password_hash:string}>('SELECT password_hash FROM users WHERE id=$1',[id])).rows[0].password_hash,'student-password');
  assert.equal((await db.query<{password_hash:string}>('SELECT password_hash FROM usuarios WHERE liftonic_id=$1',[id])).rows[0].password_hash,'!external-auth');
 }finally{await db.close();}
});
